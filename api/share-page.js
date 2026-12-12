// GET /b/<link>  (rewritten here by vercel.json)
// Serves the normal app page, with link-preview tags filled in for that binder, so a shared link
// shows "Hayden's binder · 55 cards" in iMessage, Discord, Reddit, X and Facebook.
import { appUrl } from "./_lib/server.js";
import { injectMeta, loadSharedBinder } from "./_lib/share.js";

export async function GET(request) {
  const base = appUrl(request);
  const reqUrl = new URL(request.url);
  const slug = reqUrl.searchParams.get("slug") || reqUrl.pathname.split("/").pop() || "";

  let html;
  try {
    const res = await fetch(`${new URL(request.url).origin}/index.html`, { headers: { accept: "text/html" } });
    html = await res.text();
  } catch {
    return Response.redirect(`${base}/`, 302);
  }

  let meta = {
    title: "A shared binder · Collector's Binder",
    description: "Browse this Pokémon card binder, then catalogue your own collection free.",
    url: `${base}/b/${encodeURIComponent(slug)}`,
    image: `${base}/icons/pwa-512.png`,
  };
  try {
    const b = await loadSharedBinder(slug, { withPhotos: false });
    if (b) {
      const who = b.owner.name === "A collector" ? "A collector's" : `${b.owner.name}'s`;
      const worth =
        b.showValues && b.stats.total != null
          ? ` · ${new Intl.NumberFormat("en-US", { style: "currency", currency: b.owner.currency }).format(b.stats.total)}`
          : "";
      meta = {
        ...meta,
        title: `${who} Pokémon card binder`,
        description: `${b.stats.cards} cards${worth}. Flip through the binder, then start your own free.`,
      };
    }
  } catch {
    /* fall back to generic tags */
  }

  return new Response(injectMeta(html, meta), {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=0, s-maxage=300",
    },
  });
}
