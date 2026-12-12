import { createClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "./config.js";

// The anon/publishable key is safe in the browser: Row-Level Security decides what each user can touch.
// A bad setting must never crash the whole app, so problems are reported as CONFIG_ERROR instead.
export let CONFIG_ERROR = "";
let client = null;

if (SUPABASE_URL && SUPABASE_ANON_KEY) {
  try {
    const u = new URL(SUPABASE_URL);
    if (u.protocol !== "https:" && u.hostname !== "localhost" && u.hostname !== "127.0.0.1") {
      throw new Error("must start with https://");
    }
    if (u.pathname !== "/" && u.pathname !== "") {
      throw new Error("should be only the project address, like https://abcd1234.supabase.co (no /rest/v1 or other path)");
    }
    client = createClient(u.origin, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" },
    });
  } catch (e) {
    CONFIG_ERROR = `VITE_SUPABASE_URL ${e?.message?.startsWith("must") || e?.message?.startsWith("should") ? e.message : "isn't a valid web address (it should look like https://abcd1234.supabase.co)"}.`;
    console.error("Supabase setup failed:", e);
  }
} else {
  CONFIG_ERROR = `Missing ${[!SUPABASE_URL && "VITE_SUPABASE_URL", !SUPABASE_ANON_KEY && "VITE_SUPABASE_ANON_KEY"].filter(Boolean).join(" and ")}.`;
}

export const supabase = client;

/**
 * Confirm the Supabase project can actually be reached. Returns "" when it can, otherwise a message
 * that names the address being used (the project address is public, so it's safe to show).
 */
export async function checkSupabase() {
  if (!client) return CONFIG_ERROR;
  const host = new URL(SUPABASE_URL).host;
  try {
    const res = await fetch(`${new URL(SUPABASE_URL).origin}/auth/v1/health`, {
      headers: { apikey: SUPABASE_ANON_KEY },
    });
    if (res.status === 401 || res.status === 403) {
      return `The database at ${host} rejected the key in VITE_SUPABASE_ANON_KEY. Use the project's anon / publishable key.`;
    }
    if (!res.ok && res.status >= 500) {
      return `The database at ${host} isn't responding (error ${res.status}). If the project was just created or paused, wait a minute and reload.`;
    }
    return "";
  } catch {
    return `Can't reach the database at ${host}. Check that VITE_SUPABASE_URL is exactly your Supabase Project URL (https://<project-ref>.supabase.co) and that the project isn't paused.`;
  }
}
