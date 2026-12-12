// POST /api/delete-account  { confirm: "DELETE" }
// Cancels any subscription, removes the user's photos, cards and login. Required for the privacy policy.
import { HttpError, getProfile, handle, json, readJson, requireUser, stripe, supabaseAdmin } from "./_lib/server.js";

async function removeAllPhotos(db, userId) {
  const bucket = db.storage.from("card-photos");
  for (let round = 0; round < 50; round++) {
    const { data, error } = await bucket.list(userId, { limit: 1000 });
    if (error || !data || !data.length) return;
    const paths = data.filter((f) => f.name && f.id).map((f) => `${userId}/${f.name}`);
    if (!paths.length) return;
    await bucket.remove(paths);
  }
}

export const POST = handle(async (request) => {
  const user = await requireUser(request);
  const { confirm } = await readJson(request);
  if (confirm !== "DELETE") throw new HttpError(400, "Type DELETE to confirm.");

  const db = supabaseAdmin();
  const profile = await getProfile(user.id);

  if (profile.stripe_subscription_id && !["canceled", "incomplete_expired"].includes(profile.subscription_status)) {
    try {
      await stripe().subscriptions.cancel(profile.stripe_subscription_id);
    } catch (e) {
      if (e?.code !== "resource_missing") throw new HttpError(502, "Couldn't cancel your subscription. Please try again.");
    }
  }

  await removeAllPhotos(db, user.id);
  const { error } = await db.auth.admin.deleteUser(user.id);
  if (error) throw new HttpError(500, "Couldn't delete your account. Please try again.");
  // profiles, cards and price_history rows are removed by ON DELETE CASCADE.
  return json({ deleted: true });
});
