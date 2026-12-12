// Stripe → database sync. Kept separate from the HTTP handler so it can be tested.

const ACTIVE = new Set(["active", "trialing"]);

function periodEnd(sub) {
  const ts = sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end ?? null;
  return ts ? new Date(ts * 1000).toISOString() : null;
}

function idOf(v) {
  return typeof v === "string" ? v : v?.id || null;
}

/**
 * Work out the Supabase user for a Stripe object: metadata first, then the saved customer id.
 */
export async function findUserId(db, { metadataUserId, customerId }) {
  if (metadataUserId) return metadataUserId;
  if (!customerId) return null;
  const { data } = await db.from("profiles").select("id").eq("stripe_customer_id", customerId).maybeSingle();
  return data?.id || null;
}

async function updateProfile(db, userId, patch) {
  const { data: current, error: readErr } = await db
    .from("profiles")
    .select("lifetime")
    .eq("id", userId)
    .maybeSingle();
  if (readErr) throw readErr;
  if (!current) throw new Error(`No profile for user ${userId}`);
  const lifetime = patch.lifetime ?? current.lifetime;
  const status = patch.subscription_status;
  const subActive = status !== undefined ? ACTIVE.has(status) : undefined;
  const next = { ...patch, updated_at: new Date().toISOString() };
  if (lifetime) {
    next.is_pro = true;
    next.pro_plan = "lifetime";
  } else if (subActive !== undefined) {
    next.is_pro = subActive;
    next.pro_plan = subActive ? "monthly" : null;
  }
  const { error } = await db.from("profiles").update(next).eq("id", userId);
  if (error) throw error;
}

export async function syncSubscription(db, sub, userIdHint) {
  const customerId = idOf(sub.customer);
  const userId = await findUserId(db, { metadataUserId: userIdHint || sub.metadata?.user_id, customerId });
  if (!userId) return { skipped: "no user for subscription " + sub.id };
  await updateProfile(db, userId, {
    stripe_customer_id: customerId,
    stripe_subscription_id: sub.status === "canceled" ? null : sub.id,
    subscription_status: sub.status,
    current_period_end: periodEnd(sub),
  });
  return { userId, status: sub.status };
}

/**
 * Handle one verified Stripe event. Returns a short description for logs.
 * stripeApi is only needed to look up subscriptions and cancel them after a lifetime purchase.
 */
export async function handleStripeEvent(db, stripeApi, event) {
  const obj = event.data.object;
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const customerId = idOf(obj.customer);
      const userId = await findUserId(db, {
        metadataUserId: obj.metadata?.user_id || obj.client_reference_id,
        customerId,
      });
      if (!userId) return { skipped: "no user for session " + obj.id };

      if (obj.mode === "payment") {
        if (obj.payment_status !== "paid") return { pending: obj.id };
        await updateProfile(db, userId, { stripe_customer_id: customerId, lifetime: true });
        // A lifetime unlock replaces any running monthly plan: stop it renewing.
        const { data: p } = await db.from("profiles").select("stripe_subscription_id").eq("id", userId).maybeSingle();
        if (p?.stripe_subscription_id) {
          try {
            await stripeApi.subscriptions.update(p.stripe_subscription_id, { cancel_at_period_end: true });
          } catch (e) {
            console.error("Couldn't schedule cancellation of", p.stripe_subscription_id, e?.message);
          }
        }
        return { userId, unlocked: "lifetime" };
      }

      if (obj.mode === "subscription" && obj.subscription) {
        const sub =
          typeof obj.subscription === "string" ? await stripeApi.subscriptions.retrieve(obj.subscription) : obj.subscription;
        return syncSubscription(db, sub, userId);
      }
      return { ignored: "session mode " + obj.mode };
    }

    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "customer.subscription.paused":
    case "customer.subscription.resumed":
      return syncSubscription(db, obj);

    case "charge.refunded": {
      // A fully refunded lifetime purchase removes lifetime access.
      if (!obj.refunded) return { ignored: "partial refund" };
      let meta = obj.metadata || {};
      const piId = idOf(obj.payment_intent);
      if (meta.plan !== "lifetime" && piId) {
        const pi = await stripeApi.paymentIntents.retrieve(piId);
        meta = pi.metadata || {};
      }
      const customerId = idOf(obj.customer);
      const userId = await findUserId(db, { metadataUserId: meta.user_id, customerId });
      if (!userId || meta.plan !== "lifetime") return { ignored: "refund not for lifetime" };
      const { data: p } = await db
        .from("profiles")
        .select("subscription_status")
        .eq("id", userId)
        .maybeSingle();
      await updateProfile(db, userId, {
        lifetime: false,
        subscription_status: p?.subscription_status ?? null,
      });
      return { userId, revoked: "lifetime" };
    }

    default:
      return { ignored: event.type };
  }
}
