// Accepts the forms people commonly paste and returns the Supabase project origin:
//   https://<ref>.supabase.co                      (correct)
//   https://<ref>.supabase.co/rest/v1/  or /auth/v1 (API endpoint)
//   https://supabase.com/dashboard/project/<ref>/…  (dashboard link)
//   <ref>                                           (bare project reference)
// Throws with a readable message for anything else.
export function normalizeSupabaseUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) throw new Error("is empty");
  if (/^[a-z0-9]{15,40}$/i.test(s)) return `https://${s.toLowerCase()}.supabase.co`;
  let u;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    throw new Error("isn't a valid web address (it should look like https://abcd1234.supabase.co)");
  }
  const dash = u.pathname.match(/\/project\/([a-z0-9]{15,40})/i);
  if (/(^|\.)supabase\.com$/i.test(u.hostname) && dash) return `https://${dash[1].toLowerCase()}.supabase.co`;
  if (u.protocol !== "https:" && u.hostname !== "localhost" && u.hostname !== "127.0.0.1") {
    throw new Error("must start with https://");
  }
  return u.origin;
}
