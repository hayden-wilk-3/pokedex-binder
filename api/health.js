// GET /api/health
// Reports which server settings work, without revealing any values. Safe to call publicly.
import { env, json, stripe, supabaseAdmin } from "./_lib/server.js";

async function check(fn) {
  try {
    const detail = await fn();
    return { ok: true, ...(detail ? { detail } : {}) };
  } catch (e) {
    return { ok: false, error: String(e?.message || e).slice(0, 200) };
  }
}

export async function GET() {
  const present = (k) => Boolean(env(k, { optional: true }));
  const result = {
    settings: Object.fromEntries(
      ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "VITE_SUPABASE_URL", "VITE_SUPABASE_ANON_KEY", "STRIPE_SECRET_KEY",
        "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_MONTHLY", "STRIPE_PRICE_LIFETIME", "APP_URL"].map((k) => [k, present(k)])
    ),
    database: await check(async () => {
      const { count, error } = await supabaseAdmin().from("profiles").select("id", { count: "exact", head: true });
      if (error) throw new Error(`${error.code || ""} ${error.message}`.trim());
      return `profiles table reachable (${count ?? 0} accounts)`;
    }),
    cardsTable: await check(async () => {
      const { error } = await supabaseAdmin().from("cards").select("id", { head: true }).limit(1);
      if (error) throw new Error(`${error.code || ""} ${error.message}`.trim());
    }),
    photoBucket: await check(async () => {
      const { error } = await supabaseAdmin().storage.getBucket("card-photos");
      if (error) throw new Error(error.message);
    }),
    stripe: await check(async () => {
      const p = await stripe().prices.retrieve(env("STRIPE_PRICE_MONTHLY"));
      return p.livemode ? "live mode" : "test mode";
    }),
  };
  const ok = result.database.ok && result.cardsTable.ok && result.photoBucket.ok && result.stripe.ok;
  return json({ ok, ...result }, ok ? 200 : 500);
}
