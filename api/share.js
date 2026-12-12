// GET  /api/share   → the signed-in user's sharing settings
// POST /api/share   { enabled?, displayName?, showValues?, newLink? } → update them
// Sharing is free on every plan. Links are random and can be replaced at any time.
import { HttpError, handle, json, readJson, requireUser, supabaseAdmin } from "./_lib/server.js";
import { cleanDisplayName, newSlug } from "./_lib/share.js";

function view(p) {
  return {
    enabled: Boolean(p.share_enabled),
    slug: p.share_slug || null,
    displayName: p.display_name || "",
    showValues: p.share_show_values !== false,
  };
}

async function load(userId) {
  const { data, error } = await supabaseAdmin()
    .from("profiles")
    .select("share_enabled, share_slug, display_name, share_show_values")
    .eq("id", userId)
    .maybeSingle();
  if (error) {
    if (/column .* does not exist/i.test(error.message)) {
      throw new HttpError(500, "Sharing isn't set up in the database yet. Run supabase/migrations/002_sharing.sql.");
    }
    throw new HttpError(500, "Couldn't load your sharing settings.");
  }
  if (!data) throw new HttpError(404, "Account not found.");
  return data;
}

export const GET = handle(async (request) => {
  const user = await requireUser(request);
  return json(view(await load(user.id)));
});

export const POST = handle(async (request) => {
  const user = await requireUser(request);
  const body = await readJson(request);
  const current = await load(user.id);

  const patch = { updated_at: new Date().toISOString() };
  if (typeof body.enabled === "boolean") patch.share_enabled = body.enabled;
  if (typeof body.showValues === "boolean") patch.share_show_values = body.showValues;
  if (body.displayName !== undefined) patch.display_name = cleanDisplayName(body.displayName);

  const needSlug = body.newLink === true || ((patch.share_enabled ?? current.share_enabled) && !current.share_slug);

  for (let attempt = 0; attempt < 5; attempt++) {
    const next = needSlug ? { ...patch, share_slug: newSlug() } : patch;
    const { data, error } = await supabaseAdmin()
      .from("profiles")
      .update(next)
      .eq("id", user.id)
      .select("share_enabled, share_slug, display_name, share_show_values")
      .single();
    if (!error) return json(view(data));
    if (error.code === "23505" && needSlug) continue; // slug collision: try another
    throw new HttpError(500, "Couldn't save your sharing settings.");
  }
  throw new HttpError(500, "Couldn't create a link. Please try again.");
});
