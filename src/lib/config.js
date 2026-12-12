// Public settings, read from VITE_* environment variables at build time.
const e = import.meta.env;

export const SUPABASE_URL = String(e.VITE_SUPABASE_URL || "").trim().replace(/\/+$/, "");
export const SUPABASE_ANON_KEY = String(e.VITE_SUPABASE_ANON_KEY || "").trim();
export const CONFIGURED = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

export const APP_NAME = e.VITE_APP_NAME || "Collector's Binder";
export const BUSINESS_NAME = e.VITE_BUSINESS_NAME || APP_NAME;
export const CONTACT_EMAIL = e.VITE_CONTACT_EMAIL || "";
export const LEGAL_EFFECTIVE_DATE = e.VITE_LEGAL_EFFECTIVE_DATE || "2026-12-12";
export const GOVERNING_LAW = e.VITE_GOVERNING_LAW || "";
export const GOOGLE_ENABLED = String(e.VITE_GOOGLE_AUTH ?? "true").toLowerCase() !== "false";

// Must match free_limit in supabase/schema.sql (the database enforces it).
export const FREE_CARD_LIMIT = 15;
