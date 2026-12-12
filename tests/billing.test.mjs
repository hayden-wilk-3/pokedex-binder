// Tests the Stripe → database sync logic and webhook signature checking, without network access.
import assert from "node:assert/strict";
import Stripe from "stripe";
import { RetryableError, handleStripeEvent } from "../api/_lib/billing.js";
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

// Fake Stripe whose objects can be changed between events: handlers must read the CURRENT state.
const MONTHLY = "price_monthly", LIFETIME = "price_lifetime";
const cfg = { monthlyPriceId: MONTHLY, lifetimePriceId: LIFETIME };
const state = {
  subs: { sub_1: { id: "sub_1", status: "active", customer: "cus_1", metadata: { user_id: "u1" }, items: { data: [{ price: { id: MONTHLY }, current_period_end: 1800000000 }] } } },
  sessions: {
    cs_1: { id: "cs_1", mode: "subscription", subscription: "sub_1", customer: "cus_1", client_reference_id: "u1", metadata: { user_id: "u1", plan: "monthly" } },
    cs_2: { id: "cs_2", mode: "payment", payment_status: "paid", customer: "cus_1", amount_subtotal: 2999, metadata: { user_id: "u1", plan: "lifetime" }, line_items: { data: [{ price: { id: LIFETIME } }] } },
    cs_bad: { id: "cs_bad", mode: "payment", payment_status: "paid", customer: "cus_1", metadata: { user_id: "u1", plan: "lifetime" }, line_items: { data: [{ price: { id: "price_other" } }] } },
  },
  charges: {},
};
const calls = [];
const fakeStripe = {
  subscriptions: {
    retrieve: async (id) => structuredClone(state.subs[id]),
    update: async (id, p, opts) => { calls.push(["update", id, p, opts]); return {}; },
  },
  checkout: { sessions: { retrieve: async (id) => structuredClone(state.sessions[id]) } },
  charges: { retrieve: async (id) => structuredClone(state.charges[id]) },
  paymentIntents: { retrieve: async () => ({ metadata: { user_id: "u2", plan: "lifetime" } }) },
};
const ev = (type, object) => ({ type, data: { object } });

const p = { id: "u1", lifetime: false, is_pro: false, pro_plan: null, stripe_customer_id: "cus_1", stripe_subscription_id: null, subscription_status: null };
const db = fakeDb([p]);

// 1. Monthly checkout → Pro (session and subscription fetched fresh)
await handleStripeEvent(db, fakeStripe, ev("checkout.session.completed", { id: "cs_1" }), cfg);
assert.equal(p.is_pro, true); assert.equal(p.pro_plan, "monthly"); assert.equal(p.stripe_subscription_id, "sub_1");
assert.equal(p.current_period_end, new Date(1800000000 * 1000).toISOString());

// 2. Renewal fails → invoice.payment_failed re-syncs the subscription (now past_due) → not Pro
state.subs.sub_1.status = "past_due";
await handleStripeEvent(db, fakeStripe, ev("invoice.payment_failed", { id: "in_1", parent: { subscription_details: { subscription: "sub_1" } } }), cfg);
assert.equal(p.is_pro, false); assert.equal(p.subscription_status, "past_due");

// 3. Card updated → invoice.paid → active again
state.subs.sub_1.status = "active";
await handleStripeEvent(db, fakeStripe, ev("invoice.paid", { id: "in_2", subscription: "sub_1" }), cfg);
assert.equal(p.is_pro, true);

// 4. OUT OF ORDER: a stale "past_due" event arrives late, but Stripe now says active → stays Pro
await handleStripeEvent(db, fakeStripe, ev("customer.subscription.updated", { id: "sub_1", status: "past_due" }), cfg);
assert.equal(p.is_pro, true, "stale event payload must not override current state");

// 5. DUPLICATE: same event twice is harmless
await handleStripeEvent(db, fakeStripe, ev("invoice.paid", { id: "in_2", subscription: "sub_1" }), cfg);
assert.equal(p.is_pro, true);

// 6. Lifetime while subscribed → lifetime Pro; subscription set to cancel at period end, idempotently
await handleStripeEvent(db, fakeStripe, ev("checkout.session.completed", { id: "cs_2" }), cfg);
assert.equal(p.lifetime, true); assert.equal(p.pro_plan, "lifetime");
assert.deepEqual(calls[0].slice(0, 3), ["update", "sub_1", { cancel_at_period_end: true }]);
assert.equal(calls[0][3].idempotencyKey, "lifetime-cancel-cs_2");

// 7. Subscription later ends → still Pro (lifetime)
state.subs.sub_1.status = "canceled";
await handleStripeEvent(db, fakeStripe, ev("customer.subscription.deleted", { id: "sub_1" }), cfg);
assert.equal(p.is_pro, true); assert.equal(p.stripe_subscription_id, null);

// 8. A paid session for the wrong price is rejected, not unlocked
const q0 = { id: "u1", lifetime: false, is_pro: false, stripe_customer_id: "cus_1", subscription_status: null };
await assert.rejects(() => handleStripeEvent(fakeDb([q0]), fakeStripe, ev("checkout.session.completed", { id: "cs_bad" }), cfg));
assert.equal(q0.is_pro, false);

// 9. A subscription to some other product doesn't grant Pro
state.subs.sub_other = { id: "sub_other", status: "active", customer: "cus_1", metadata: { user_id: "u1" }, items: { data: [{ price: { id: "price_other" } }] } };
const q1 = { id: "u1", lifetime: false, is_pro: false, stripe_customer_id: "cus_1", subscription_status: null };
const r9 = await handleStripeEvent(fakeDb([q1]), fakeStripe, ev("customer.subscription.created", { id: "sub_other" }), cfg);
assert.ok(r9.ignored); assert.equal(q1.is_pro, false);

// 10. Async payment: unpaid session waits; succeeded unlocks; full refund revokes
state.sessions.cs_3 = { id: "cs_3", mode: "payment", payment_status: "unpaid", customer: "cus_2", metadata: { user_id: "u2" }, line_items: { data: [{ price: { id: LIFETIME } }] } };
const q = { id: "u2", lifetime: false, is_pro: false, stripe_customer_id: "cus_2", subscription_status: null };
const db2 = fakeDb([q]);
await handleStripeEvent(db2, fakeStripe, ev("checkout.session.completed", { id: "cs_3" }), cfg);
assert.equal(q.is_pro, false);
state.sessions.cs_3.payment_status = "paid";
await handleStripeEvent(db2, fakeStripe, ev("checkout.session.async_payment_succeeded", { id: "cs_3" }), cfg);
assert.equal(q.is_pro, true);
state.charges.ch_1 = { id: "ch_1", refunded: true, customer: "cus_2", payment_intent: "pi_1", metadata: {} };
await handleStripeEvent(db2, fakeStripe, ev("charge.refunded", { id: "ch_1" }), cfg);
assert.equal(q.is_pro, false); assert.equal(q.lifetime, false);

// 11. Webhook before our save: user reference with no profile yet → RetryableError (Stripe retries)
await assert.rejects(
  () => handleStripeEvent(fakeDb([]), fakeStripe, ev("checkout.session.completed", { id: "cs_1" }), cfg),
  (e) => e instanceof RetryableError
);

// 12. Unknown customer with no reference is skipped, not crashed
state.subs.sub_x = { id: "sub_x", status: "active", customer: "cus_unknown", metadata: {}, items: { data: [{ price: { id: MONTHLY } }] } };
const r12 = await handleStripeEvent(fakeDb([]), fakeStripe, ev("customer.subscription.updated", { id: "sub_x" }), cfg);
assert.ok(r12.skipped);

// 13. Signature verification
const s = new Stripe("sk_test_123");
const payload = JSON.stringify({ id: "evt_1", type: "ping", data: { object: {} } });
const secret = "whsec_test_secret";
const header = s.webhooks.generateTestHeaderString({ payload, secret });
const evt = await s.webhooks.constructEventAsync(payload, header, secret);
assert.equal(evt.id, "evt_1");
await assert.rejects(() => s.webhooks.constructEventAsync(payload.replace("ping", "pong"), header, secret));
await assert.rejects(() => s.webhooks.constructEventAsync(payload, header, "whsec_wrong"));

// 14. Price helpers
assert.deepEqual(numberCandidates("016/080"), ["16"]);
assert.deepEqual(numberCandidates("XY124"), ["XY124"]);
assert.deepEqual(numberCandidates("SVP 194"), ["SVP194", "194"]);
assert.equal(pickPrice({ tcgplayer: { prices: { normal: { market: 1 }, reverseHolofoil: { market: 3.456 } } } }, "Reverse Holo").value, 3.46);
assert.equal(pickPrice({ tcgplayer: { prices: { holofoil: { market: 200 } } } }, "Full Art Holo EX").value, 200);

assert.deepEqual(nameCandidates("M Charizard EX"), ["M Charizard EX", "M Charizard-EX"]);
assert.deepEqual(nameCandidates("Lurantis ex"), ["Lurantis ex"]);
assert.deepEqual(nameCandidates("Incineroar GX"), ["Incineroar GX", "Incineroar-GX"]);

// 15. Matching against a recorded API response (M Charizard-EX search, trimmed)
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

// 16. Supabase address normalisation
const { normalizeSupabaseUrl } = await import("../src/lib/supabaseUrl.js");
const ref = "abcdefghijklmnopqrst";
for (const input of [
  `https://${ref}.supabase.co`, `https://${ref}.supabase.co/`, `https://${ref}.supabase.co/rest/v1/`,
  `${ref}.supabase.co`, ` https://${ref}.supabase.co/auth/v1 `, `https://supabase.com/dashboard/project/${ref}/settings/api`, ref,
]) assert.equal(normalizeSupabaseUrl(input), `https://${ref}.supabase.co`, input);
assert.throws(() => normalizeSupabaseUrl(""));
assert.throws(() => normalizeSupabaseUrl("http://example.com"));
console.log("Supabase URL normalisation tests passed.");

// 17. Sharing helpers
const { newSlug, validSlug, cleanDisplayName, publicCard, injectMeta } = await import("../api/_lib/share.js");
const slugs = new Set(Array.from({ length: 2000 }, () => newSlug()));
assert.equal(slugs.size, 2000);
for (const s of slugs) assert.ok(validSlug(s) && s.length === 10, s);
assert.equal(validSlug("../etc"), false);
assert.equal(cleanDisplayName("  <b>Hayden</b>   W  "), "bHayden/b W");
assert.equal(cleanDisplayName(""), null);
const pc = publicCard({ id: "1", name: "Mew", note: "secret", psaNote: "x", source: "s", value: 10, psa10: 99, qty: 2, priced: "2026-01-01" }, false);
assert.equal(pc.note, ""); assert.equal(pc.value, 0); assert.equal(pc.psa10, null); assert.equal(pc.priced, "");
assert.equal(publicCard({ value: 10, qty: 1, note: "n" }, true).value, 10);
assert.equal(publicCard({ value: 10, qty: 1, note: "n" }, true).note, "");
const html = '<html><head><title>X</title><meta name="description" content="d" /></head><body></body></html>';
const out = injectMeta(html, { title: 'Hayden\'s "best" <binder>', description: "55 cards", url: "https://x/b/abc", image: "https://x/i.png" });
assert.ok(out.includes('<title>Hayden&#39;s &quot;best&quot; &lt;binder&gt;</title>'));
assert.ok(out.includes('property="og:image" content="https://x/i.png"'));
assert.ok(!out.includes("<binder>"));
console.log("Sharing helper tests passed.");
