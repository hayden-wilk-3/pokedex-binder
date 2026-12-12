// Shared helpers for the Vercel serverless functions in /api.
// Files and folders that start with "_" are not exposed as routes by Vercel.
import { createClient } from "@supabase/supabase-js";
import Stripe from "stripe";
import { normalizeSupabaseUrl } from "../../src/lib/supabaseUrl.js";

export const FREE_CARD_LIMIT = 15;

export function env(name, { optional = false } = {}) {
  const v = process.env[name];
  if (!v && !optional) throw new HttpError(500, `Server is missing the ${name} setting.`);
  return v || "";
}

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

let admin;
/** Supabase client with the service-role key: bypasses RLS, so use it only on the server. */
export function supabaseAdmin() {
  if (!admin) {
    admin = createClient(supabaseOrigin(), env("SUPABASE_SERVICE_ROLE_KEY").trim(), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return admin;
}

let stripeClient;
export function stripe() {
  if (!stripeClient) {
    stripeClient = new Stripe(env("STRIPE_SECRET_KEY"), {
      maxNetworkRetries: 2,
      appInfo: { name: "collectors-binder" },
    });
  }
  return stripeClient;
}

/** The public site address, without a trailing slash. */
export function appUrl(request) {
  const configured = env("APP_URL", { optional: true });
  if (configured) return configured.replace(/\/+$/, "");
  return new URL(request.url).origin;
}

function supabaseOrigin() {
  try {
    return normalizeSupabaseUrl(env("SUPABASE_URL", { optional: true }) || env("VITE_SUPABASE_URL"));
  } catch (e) {
    throw new HttpError(500, `SUPABASE_URL ${e.message}.`);
  }
}

/**
 * Verify the caller's Supabase session (Authorization: Bearer <access token>).
 * Uses Supabase Auth's /user endpoint with the public key, so a sign-in check never depends on the
 * service-role key being right; problems with server settings are logged and reported separately.
 */
export async function requireUser(request) {
  const header = request.headers.get("authorization") || "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  if (!token) throw new HttpError(401, "Please sign in.");
  const apikey = (env("VITE_SUPABASE_ANON_KEY", { optional: true }) || env("SUPABASE_SERVICE_ROLE_KEY")).trim();
  let res;
  try {
    res = await fetch(`${supabaseOrigin()}/auth/v1/user`, {
      headers: { apikey, authorization: `Bearer ${token}` },
    });
  } catch (e) {
    console.error("requireUser: can't reach Supabase Auth:", e?.message);
    throw new HttpError(503, "The sign-in server can't be reached right now. Please try again.");
  }
  if (res.status === 401 || res.status === 403) {
    const body = await res.text().catch(() => "");
    // An API-key problem is a server setting, not an expired session.
    if (/api key|apikey/i.test(body)) {
      console.error("requireUser: Supabase rejected the API key:", body.slice(0, 200));
      throw new HttpError(500, "The server's Supabase key is set up wrong. Please contact support.");
    }
    throw new HttpError(401, "Your session has expired. Please sign in again.");
  }
  if (!res.ok) {
    console.error("requireUser: unexpected Supabase Auth response", res.status);
    throw new HttpError(503, "The sign-in server had a problem. Please try again.");
  }
  const user = await res.json();
  if (!user?.id) throw new HttpError(401, "Your session has expired. Please sign in again.");
  return user;
}

export async function getProfile(userId) {
  const { data, error } = await supabaseAdmin().from("profiles").select("*").eq("id", userId).maybeSingle();
  if (error) {
    console.error("getProfile failed:", error.message, error.code);
    throw new HttpError(500, "Couldn't load your account.");
  }
  if (!data) throw new HttpError(404, "Account not found.");
  return data;
}

export async function requirePro(userId) {
  const profile = await getProfile(userId);
  if (!profile.is_pro) throw new HttpError(402, "This feature is part of Pro.");
  return profile;
}

export function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}

/** Wrap a handler so thrown HttpErrors become JSON responses and other errors are logged. */
export function handle(fn) {
  return async (request) => {
    try {
      return await fn(request);
    } catch (e) {
      if (e instanceof HttpError) {
        if (e.status >= 500) console.error(`${new URL(request.url).pathname}: ${e.message}`);
        return json({ error: e.message }, e.status);
      }
      console.error(e);
      return json({ error: "Something went wrong. Please try again." }, 500);
    }
  };
}

export async function readJson(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

/** Convert a database row into the card shape the app uses. */
export function rowToCard(r) {
  return {
    id: r.id,
    entry: r.entry_no,
    name: r.name,
    pokemon: r.pokemon,
    type: r.type,
    set: r.set_name,
    number: r.number,
    rarity: r.rarity,
    variant: r.variant,
    language: r.language,
    condition: r.condition,
    qty: r.qty,
    value: r.value === null ? 0 : Number(r.value),
    psa8: r.psa8 === null ? null : Number(r.psa8),
    psa9: r.psa9 === null ? null : Number(r.psa9),
    psa10: r.psa10 === null ? null : Number(r.psa10),
    psaNote: r.psa_note,
    priced: r.priced || "",
    source: r.source,
    note: r.note,
    page: r.page,
    slot: r.slot,
    image: r.image_path
      ? r.image_path.startsWith("seed:") || r.image_path.startsWith("https://")
        ? r.image_path
        : "storage:" + r.image_path
      : null,
  };
}

export async function fetchAllCards(userId) {
  const out = [];
  const size = 1000;
  for (let from = 0; ; from += size) {
    const { data, error } = await supabaseAdmin()
      .from("cards")
      .select("*")
      .eq("user_id", userId)
      .order("entry_no", { ascending: true })
      .range(from, from + size - 1);
    if (error) throw new HttpError(500, "Couldn't load your cards.");
    out.push(...data);
    if (data.length < size) break;
  }
  return out;
}
