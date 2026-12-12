import { createClient } from "@supabase/supabase-js";
import { CONFIGURED, SUPABASE_ANON_KEY, SUPABASE_URL } from "./config.js";

// The anon/publishable key is safe in the browser: Row-Level Security decides what each user can touch.
export const supabase = CONFIGURED
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" },
    })
  : null;
