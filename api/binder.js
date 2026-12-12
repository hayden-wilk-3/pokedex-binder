// GET /api/binder?slug=<link>
// Public, read-only view of a binder whose owner turned sharing on. No sign-in needed.
import { HttpError, handle, json } from "./_lib/server.js";
import { loadSharedBinder } from "./_lib/share.js";

export const GET = handle(async (request) => {
  const slug = new URL(request.url).searchParams.get("slug") || "";
  const binder = await loadSharedBinder(slug);
  if (!binder) throw new HttpError(404, "This binder isn't shared, or the link has changed.");
  return json(binder, 200, { "cache-control": "public, max-age=60, s-maxage=60" });
});
