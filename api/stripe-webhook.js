// POST /api/stripe-webhook
// Stripe calls this after payments and subscription changes. The signature is verified against
// STRIPE_WEBHOOK_SECRET on the raw body before anything is trusted. Each event is recorded once,
// and every handler re-fetches the current object from Stripe, so duplicates and out-of-order
// deliveries are harmless.
import { env, json, stripe, supabaseAdmin } from "./_lib/server.js";
import { RetryableError, handleStripeEvent } from "./_lib/billing.js";

export async function POST(request) {
  const signature = request.headers.get("stripe-signature");
  if (!signature) return json({ error: "Missing Stripe signature." }, 400);

  const raw = await request.text();
  let event;
  try {
    event = await stripe().webhooks.constructEventAsync(raw, signature, env("STRIPE_WEBHOOK_SECRET"));
  } catch (e) {
    console.warn("Rejected webhook:", e?.message);
    return json({ error: "Invalid signature." }, 400);
  }

  const db = supabaseAdmin();

  // Idempotency: Stripe may deliver the same event more than once.
  const { error: dupErr } = await db.from("stripe_events").insert({ id: event.id, type: event.type });
  if (dupErr) {
    if (dupErr.code === "23505") return json({ received: true, duplicate: true });
    console.error("Couldn't record event", event.id, dupErr.message);
    return json({ error: "Database unavailable." }, 500);
  }

  try {
    const result = await handleStripeEvent(db, stripe(), event, {
      monthlyPriceId: env("STRIPE_PRICE_MONTHLY", { optional: true }),
      lifetimePriceId: env("STRIPE_PRICE_LIFETIME", { optional: true }),
    });
    console.log("stripe", event.type, event.id, JSON.stringify(result));
    return json({ received: true });
  } catch (e) {
    // Forget the event so Stripe's automatic retry processes it again.
    await db.from("stripe_events").delete().eq("id", event.id);
    if (e instanceof RetryableError) {
      console.warn("Webhook not ready, Stripe will retry", event.type, event.id, e.message);
      return json({ error: "Not ready yet." }, 503);
    }
    console.error("Webhook handling failed", event.type, event.id, e);
    return json({ error: "Handler failed." }, 500);
  }
}
