// POST /api/stripe-webhook
// Stripe calls this after payments and subscription changes. The signature is verified
// against STRIPE_WEBHOOK_SECRET before anything is trusted, and each event is processed once.
import { env, json, stripe, supabaseAdmin } from "./_lib/server.js";
import { handleStripeEvent } from "./_lib/billing.js";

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
    const result = await handleStripeEvent(db, stripe(), event);
    console.log("stripe", event.type, event.id, JSON.stringify(result));
    return json({ received: true });
  } catch (e) {
    // Forget the event so Stripe's automatic retry can process it again.
    await db.from("stripe_events").delete().eq("id", event.id);
    console.error("Webhook handling failed", event.type, event.id, e);
    return json({ error: "Handler failed." }, 500);
  }
}
