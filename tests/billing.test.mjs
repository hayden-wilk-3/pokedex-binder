// Tests the Stripe → database sync logic and webhook signature checking, without network access.
import assert from "node:assert/strict";
import Stripe from "stripe";
import { handleStripeEvent } from "../api/_lib/billing.js";
import { nameCandidates, numberCandidates, pickPrice } from "../api/_lib/prices.js";

function fakeDb(rows) {
  const t = { profiles: rows };
  return {
    from(table) {
      const list = t[table];
      let filters = [];
      let op = "select";
      let patch = null;
      const api = {
        select() { return api; },
        update(p) { op = "update"; patch = p; return api; },
        eq(k, v) { filters.push([k, v]); if (op === "update") { for (const r of list) if (filters.every(([a, b]) => r[a] === b)) Object.assign(r, patch); return Promise.resolve({ error: null }); } return api; },
        maybeSingle() { const r = list.find((x) => filters.every(([a, b]) => x[a] === b)) || null; return Promise.resolve({ data: r ? { ...r } : null, error: null }); },
      };
      return api;
    },
  };
}

const calls = [];
const fakeStripe = {
  subscriptions: {
    retrieve: async (id) => ({ id, status: "active", customer: "cus_1", metadata: { user_id: "u1" }, items: { data: [{ current_period_end: 1800000000 }] } }),
    update: async (id, p) => { calls.push(["update", id, p]); return {}; },
  },
  paymentIntents: { retrieve: async () => ({ metadata: { user_id: "u1", plan: "lifetime" } }) },
};

const p = { id: "u1", lifetime: false, is_pro: false, pro_plan: null, stripe_customer_id: null, stripe_subscription_id: null, subscription_status: null };
const db = fakeDb([p]);

// 1. Monthly checkout → Pro
await handleStripeEvent(db, fakeStripe, { type: "checkout.session.completed", data: { object: { id: "cs_1", mode: "subscription", subscription: "sub_1", customer: "cus_1", client_reference_id: "u1", metadata: { user_id: "u1", plan: "monthly" } } } });
assert.equal(p.is_pro, true); assert.equal(p.pro_plan, "monthly"); assert.equal(p.stripe_subscription_id, "sub_1");
assert.equal(p.current_period_end, new Date(1800000000 * 1000).toISOString());

// 2. Payment fails → past_due → not Pro
await handleStripeEvent(db, fakeStripe, { type: "customer.subscription.updated", data: { object: { id: "sub_1", status: "past_due", customer: "cus_1", metadata: {} } } });
assert.equal(p.is_pro, false); assert.equal(p.pro_plan, null);

// 3. Recovered
await handleStripeEvent(db, fakeStripe, { type: "customer.subscription.updated", data: { object: { id: "sub_1", status: "active", customer: "cus_1", metadata: {} } } });
assert.equal(p.is_pro, true);

// 4. Lifetime purchase while subscribed → lifetime Pro, subscription set to cancel at period end
await handleStripeEvent(db, fakeStripe, { type: "checkout.session.completed", data: { object: { id: "cs_2", mode: "payment", payment_status: "paid", customer: "cus_1", metadata: { user_id: "u1", plan: "lifetime" } } } });
assert.equal(p.lifetime, true); assert.equal(p.pro_plan, "lifetime");
assert.deepEqual(calls[0], ["update", "sub_1", { cancel_at_period_end: true }]);

// 5. Subscription ends later → still Pro thanks to lifetime
await handleStripeEvent(db, fakeStripe, { type: "customer.subscription.deleted", data: { object: { id: "sub_1", status: "canceled", customer: "cus_1", metadata: {} } } });
assert.equal(p.is_pro, true); assert.equal(p.stripe_subscription_id, null);

// 6. Unpaid async lifetime checkout does nothing; full refund of lifetime revokes
const q = { id: "u2", lifetime: false, is_pro: false, stripe_customer_id: "cus_2", subscription_status: null };
const db2 = fakeDb([q]);
await handleStripeEvent(db2, fakeStripe, { type: "checkout.session.completed", data: { object: { id: "cs_3", mode: "payment", payment_status: "unpaid", customer: "cus_2", metadata: { user_id: "u2" } } } });
assert.equal(q.is_pro, false);
await handleStripeEvent(db2, fakeStripe, { type: "checkout.session.async_payment_succeeded", data: { object: { id: "cs_3", mode: "payment", payment_status: "paid", customer: "cus_2", metadata: { user_id: "u2" } } } });
assert.equal(q.is_pro, true);
await handleStripeEvent(db2, { ...fakeStripe, paymentIntents: { retrieve: async () => ({ metadata: { user_id: "u2", plan: "lifetime" } }) } }, { type: "charge.refunded", data: { object: { refunded: true, customer: "cus_2", payment_intent: "pi_1", metadata: {} } } });
assert.equal(q.is_pro, false); assert.equal(q.lifetime, false);

// 7. Unknown customer is skipped, not crashed
const r = await handleStripeEvent(fakeDb([]), fakeStripe, { type: "customer.subscription.updated", data: { object: { id: "sub_x", status: "active", customer: "cus_unknown", metadata: {} } } });
assert.ok(r.skipped);

// 8. Signature verification
const s = new Stripe("sk_test_123");
const payload = JSON.stringify({ id: "evt_1", type: "ping", data: { object: {} } });
const secret = "whsec_test_secret";
const header = s.webhooks.generateTestHeaderString({ payload, secret });
const ev = await s.webhooks.constructEventAsync(payload, header, secret);
assert.equal(ev.id, "evt_1");
await assert.rejects(() => s.webhooks.constructEventAsync(payload.replace("ping", "pong"), header, secret));
await assert.rejects(() => s.webhooks.constructEventAsync(payload, header, "whsec_wrong"));

// 9. Price helpers
assert.deepEqual(numberCandidates("016/080"), ["16"]);
assert.deepEqual(numberCandidates("XY124"), ["XY124"]);
assert.deepEqual(numberCandidates("SVP 194"), ["SVP194", "194"]);
assert.equal(pickPrice({ tcgplayer: { prices: { normal: { market: 1 }, reverseHolofoil: { market: 3.456 } } } }, "Reverse Holo").value, 3.46);
assert.equal(pickPrice({ tcgplayer: { prices: { holofoil: { market: 200 } } } }, "Full Art Holo EX").value, 200);

assert.deepEqual(nameCandidates("M Charizard EX"), ["M Charizard EX", "M Charizard-EX"]);
assert.deepEqual(nameCandidates("Lurantis ex"), ["Lurantis ex"]);
assert.deepEqual(nameCandidates("Incineroar GX"), ["Incineroar GX", "Incineroar-GX"]);

// 10. Matching against a recorded API response (M Charizard-EX search, trimmed)
const { lookupPrice } = await import("../api/_lib/prices.js");
const recorded = [13, 13, 12, 69, 107, 108, 101].map((n, i) => ({
  name: "M Charizard-EX", number: String(n),
  set: { name: ["Flashfire", "Evolutions", "Generations", "Flashfire", "Flashfire", "Flashfire", "Evolutions"][i], series: "XY" },
  tcgplayer: { updatedAt: "2026/12/12", prices: { holofoil: { market: [71.47, 39.9, 159.46, 289.8, 313.61, 802.12, 125.09][i] } } },
}));
const seen = [];
globalThis.fetch = async (url) => {
  const q = decodeURIComponent(new URL(url).searchParams.get("q"));
  seen.push(q);
  const m = q.match(/^name:"([^"]+)"(?: number:"([^"]+)")?$/);
  const data = recorded.filter((c) => c.name === m[1] && (!m[2] || c.number === m[2]));
  return { ok: true, status: 200, json: async () => ({ data }) };
};
const live = await lookupPrice({ name: "M Charizard EX", number: "108/106", set: "XY Flashfire", variant: "Full Art Holo EX", language: "English" });
assert.equal(live.status, "ok"); assert.equal(live.value, 802.12);
assert.deepEqual(seen, ['name:"M Charizard EX" number:"108"', 'name:"M Charizard-EX" number:"108"']);
const ev69 = await lookupPrice({ name: "M Charizard EX", number: "69/106", set: "XY Flashfire", variant: "Holo", language: "English" });
assert.equal(ev69.value, 289.8);

console.log("All billing, webhook and price tests passed.");
