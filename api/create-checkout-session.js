// POST /api/create-checkout-session  { plan: "monthly" | "lifetime" }
// Starts Stripe Checkout for the signed-in user and returns the Checkout URL.
import { HttpError, appUrl, env, getProfile, handle, json, readJson, requireUser, stripe, supabaseAdmin } from "./_lib/server.js";

async function ensureCustomer(user, profile) {
  if (profile.stripe_customer_id) {
    try {
      const c = await stripe().customers.retrieve(profile.stripe_customer_id);
      if (!c.deleted) return c.id;
    } catch {
      /* customer was removed in Stripe: make a new one */
    }
  }
  // Idempotency key per user: a double tap or retry can never create two customers.
  const customer = await stripe().customers.create(
    { email: user.email || undefined, metadata: { user_id: user.id } },
    { idempotencyKey: `customer-${user.id}-${profile.stripe_customer_id || "new"}` }
  );
  const { error } = await supabaseAdmin()
    .from("profiles")
    .update({ stripe_customer_id: customer.id, updated_at: new Date().toISOString() })
    .eq("id", user.id);
  if (error) throw new HttpError(500, "Couldn't save your billing details.");
  return customer.id;
}

export const POST = handle(async (request) => {
  const user = await requireUser(request);
  const { plan } = await readJson(request);
  if (plan !== "monthly" && plan !== "lifetime") throw new HttpError(400, "Choose monthly or lifetime.");

  const profile = await getProfile(user.id);
  if (profile.lifetime) throw new HttpError(409, "You already have lifetime Pro.");
  if (plan === "monthly" && ["past_due", "unpaid", "incomplete"].includes(profile.subscription_status)) {
    throw new HttpError(409, "Your monthly plan has a payment problem. Use Manage subscription to update your card.");
  }
  if (plan === "monthly" && profile.is_pro && profile.pro_plan === "monthly") {
    throw new HttpError(409, "Your monthly plan is already active. Use Manage subscription to change it.");
  }

  const customer = await ensureCustomer(user, profile);
  const base = appUrl(request);
  const metadata = { user_id: user.id, plan };

  const common = {
    // Integration shape recommended by Stripe's implementation planner (hosted Checkout, web).
    ui_mode: "hosted_page",
    origin_context: "web",
    integration_identifier: "hosted_web_0001",
    customer,
    client_reference_id: user.id,
    metadata,
    success_url: `${base}/?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${base}/?checkout=cancelled`,
    allow_promotion_codes: true,
    billing_address_collection: "auto",
  };

  const session =
    plan === "monthly"
      ? await stripe().checkout.sessions.create({
          ...common,
          mode: "subscription",
          line_items: [{ price: env("STRIPE_PRICE_MONTHLY"), quantity: 1 }],
          subscription_data: { metadata, billing_mode: { type: "flexible" } },
        })
      : await stripe().checkout.sessions.create({
          ...common,
          mode: "payment",
          line_items: [{ price: env("STRIPE_PRICE_LIFETIME"), quantity: 1 }],
          payment_intent_data: { metadata },
          invoice_creation: { enabled: true, invoice_data: { metadata } },
        });

  return json({ url: session.url });
});
