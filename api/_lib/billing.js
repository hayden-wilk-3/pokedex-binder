// Stripe → database sync. Kept separate from the HTTP handler so it can be tested.
//
// Following Stripe's production guidance, every handler re-fetches the object that owns the state
// (the Checkout Session or the Subscription) from Stripe instead of trusting the event payload, so
// duplicate, late or out-of-order events can never leave stale Pro status behind.

const ACTIVE = new Set(["active", "trialing"]);
const FINAL = new Set(["canceled", "incomplete_expired"]);

export class RetryableError extends Error {}

function periodEnd(sub) {
  const ts = sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end ?? null;
  return ts ? new Date(ts * 1000).toISOString() : null;
}

function idOf(v) {
  return typeof v === "string" ? v : v?.id || null;
}

/** The subscription an invoice belongs to (older and newer API versions keep it in different places). */
function invoiceSubscriptionId(invoice) {
  return (
    idOf(invoice.subscription) ||
    idOf(invoice.parent?.subscription_details?.subscription) ||
    idOf(invoice.lines?.data?.[0]?.parent?.subscription_item_details?.subscription) ||
    null
  );
}

async function profileById(db, userId) {
  const { data, error } = await db
    .from("profiles")
    .select("id, lifetime, stripe_customer_id, stripe_subscription_id, subscription_status")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * Work out the user for a Stripe object: our own reference (metadata / client_reference_id) first,
 * then the saved customer id. A reference that points at a missing profile is retried, because the
 * profile may not be saved yet; an object we never created is skipped.
 */
export async function findUserId(db, { metadataUserId, customerId }) {
  if (metadataUserId) {
    const p = await profileById(db, metadataUserId);
    if (!p) throw new RetryableError(`Profile ${metadataUserId} not found yet`);
    if (customerId && p.stripe_customer_id && p.stripe_customer_id !== customerId) {
      throw new Error(`Customer mismatch for user ${metadataUserId}: ${customerId} vs ${p.stripe_customer_id}`);
    }
    return metadataUserId;
  }
  if (!customerId) return null;
  const { data } = await db.from("profiles").select("id").eq("stripe_customer_id", customerId).maybeSingle();
  return data?.id || null;
}

async function updateProfile(db, userId, patch) {
  const current = await profileById(db, userId);
  if (!current) throw new RetryableError(`No profile for user ${userId}`);
  const lifetime = patch.lifetime ?? current.lifetime;
  const status = patch.subscription_status !== undefined ? patch.subscription_status : current.subscription_status;
  const subActive = ACTIVE.has(status);
  const next = { ...patch, updated_at: new Date().toISOString() };
  if (lifetime) {
    next.is_pro = true;
    next.pro_plan = "lifetime";
  } else {
    next.is_pro = subActive;
    next.pro_plan = subActive ? "monthly" : null;
  }
  const { error } = await db.from("profiles").update(next).eq("id", userId);
  if (error) throw error;
}

/**
 * Store the current state of one subscription. The subscription is always fetched fresh from Stripe.
 * A profile tracks one subscription: an update for a different, older subscription is ignored unless
 * the profile's own subscription has already ended.
 */
export async function syncSubscription(db, stripeApi, subscriptionId, userIdHint, config = {}) {
  const sub = await stripeApi.subscriptions.retrieve(subscriptionId);
  if (config.monthlyPriceId) {
    const priceIds = (sub.items?.data || []).map((i) => idOf(i.price));
    if (priceIds.length && !priceIds.includes(config.monthlyPriceId)) return { ignored: `subscription ${sub.id} is not Pro` };
  }
  const customerId = idOf(sub.customer);
  const userId = await findUserId(db, { metadataUserId: userIdHint || sub.metadata?.user_id, customerId });
  if (!userId) return { skipped: "no user for subscription " + sub.id };

  const current = await profileById(db, userId);
  if (
    current?.stripe_subscription_id &&
    current.stripe_subscription_id !== sub.id &&
    !FINAL.has(current.subscription_status) &&
    FINAL.has(sub.status)
  ) {
    return { ignored: `ended subscription ${sub.id}; profile tracks ${current.stripe_subscription_id}` };
  }

  await updateProfile(db, userId, {
    stripe_customer_id: customerId,
    stripe_subscription_id: FINAL.has(sub.status) ? null : sub.id,
    subscription_status: sub.status,
    current_period_end: periodEnd(sub),
  });
  return { userId, subscription: sub.id, status: sub.status };
}

async function handleCheckoutSession(db, stripeApi, sessionId, config) {
  // Fresh copy with line items, so the amount and price can be checked.
  const session = await stripeApi.checkout.sessions.retrieve(sessionId, { expand: ["line_items"] });
  const customerId = idOf(session.customer);
  const userId = await findUserId(db, {
    metadataUserId: session.metadata?.user_id || session.client_reference_id,
    customerId,
  });
  if (!userId) return { skipped: "no user for session " + session.id };

  if (session.mode === "payment") {
    if (session.payment_status !== "paid") return { pending: session.id, payment_status: session.payment_status };
    const priceIds = (session.line_items?.data || []).map((li) => idOf(li.price));
    if (config.lifetimePriceId && !priceIds.includes(config.lifetimePriceId)) {
      throw new Error(`Session ${session.id} paid for ${priceIds.join(",")}, not the lifetime price`);
    }
    await updateProfile(db, userId, { stripe_customer_id: customerId, lifetime: true });

    // A lifetime unlock replaces any running monthly plan: stop it renewing (access is kept anyway).
    const p = await profileById(db, userId);
    if (p?.stripe_subscription_id && !FINAL.has(p.subscription_status)) {
      try {
        await stripeApi.subscriptions.update(
          p.stripe_subscription_id,
          { cancel_at_period_end: true },
          { idempotencyKey: `lifetime-cancel-${session.id}` }
        );
      } catch (e) {
        console.error("Couldn't schedule cancellation of", p.stripe_subscription_id, e?.message);
      }
    }
    return { userId, unlocked: "lifetime", session: session.id };
  }

  if (session.mode === "subscription" && session.subscription) {
    return syncSubscription(db, stripeApi, idOf(session.subscription), userId, config);
  }
  return { ignored: "session mode " + session.mode };
}

/**
 * Handle one verified Stripe event. Returns a short description for logs.
 * Throws RetryableError when our side isn't ready yet, so the webhook asks Stripe to retry.
 * config: { monthlyPriceId, lifetimePriceId } (optional; used to check the purchase is really Pro).
 */
export async function handleStripeEvent(db, stripeApi, event, config = {}) {
  const obj = event.data.object;
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
    case "checkout.session.async_payment_failed":
      return handleCheckoutSession(db, stripeApi, obj.id, config);

    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "customer.subscription.paused":
    case "customer.subscription.resumed":
      return syncSubscription(db, stripeApi, obj.id, null, config);

    case "invoice.paid":
    case "invoice.payment_failed":
    case "invoice.payment_action_required": {
      // The subscription owns the status: re-sync it (e.g. active → past_due → active).
      const subId = invoiceSubscriptionId(obj);
      if (!subId) return { ignored: "invoice without subscription" };
      const result = await syncSubscription(db, stripeApi, subId, null, config);
      return { ...result, invoice: obj.id, invoiceEvent: event.type };
    }

    case "charge.refunded": {
      // A fully refunded lifetime purchase removes lifetime access.
      const charge = await stripeApi.charges.retrieve(obj.id);
      if (!charge.refunded) return { ignored: "partial refund" };
      let meta = charge.metadata || {};
      const piId = idOf(charge.payment_intent);
      if (meta.plan !== "lifetime" && piId) {
        const pi = await stripeApi.paymentIntents.retrieve(piId);
        meta = pi.metadata || {};
      }
      if (meta.plan !== "lifetime") return { ignored: "refund not for lifetime" };
      const userId = await findUserId(db, { metadataUserId: meta.user_id, customerId: idOf(charge.customer) });
      if (!userId) return { skipped: "no user for refund " + charge.id };
      await updateProfile(db, userId, { lifetime: false });
      return { userId, revoked: "lifetime" };
    }

    default:
      return { ignored: event.type };
  }
}
