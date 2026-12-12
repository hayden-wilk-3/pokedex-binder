// GET /api/plans
// Reads the two prices straight from Stripe so the upgrade screen always shows what Stripe will charge.
import { env, handle, json, stripe } from "./_lib/server.js";

let cache = null;
let cachedAt = 0;

function describe(price) {
  return {
    id: price.id,
    amount: price.unit_amount,
    currency: price.currency,
    interval: price.recurring?.interval || null,
    intervalCount: price.recurring?.interval_count || null,
    name: typeof price.product === "object" && price.product ? price.product.name : null,
  };
}

export const GET = handle(async () => {
  if (!cache || Date.now() - cachedAt > 5 * 60 * 1000) {
    const [monthly, lifetime] = await Promise.all([
      stripe().prices.retrieve(env("STRIPE_PRICE_MONTHLY"), { expand: ["product"] }),
      stripe().prices.retrieve(env("STRIPE_PRICE_LIFETIME"), { expand: ["product"] }),
    ]);
    cache = { monthly: describe(monthly), lifetime: describe(lifetime) };
    cachedAt = Date.now();
  }
  return json(cache, 200, { "cache-control": "public, max-age=300" });
});
