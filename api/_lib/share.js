// Helpers for public, read-only binder links.
import { randomBytes } from "node:crypto";
import { HttpError, rowToCard, supabaseAdmin } from "./server.js";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

/** 10 characters from a 57-letter alphabet: about 58 bits, so links can't be guessed. */
export function newSlug(len = 10) {
  const bytes = randomBytes(len * 2);
  let out = "";
  for (let i = 0; out.length < len && i < bytes.length; i++) {
    const v = bytes[i];
    if (v < 228) out += ALPHABET[v % 57]; // 228 = 57 * 4, avoids modulo bias
  }
  while (out.length < len) out += ALPHABET[randomBytes(1)[0] % 57];
  return out;
}

export function validSlug(s) {
  return typeof s === "string" && /^[A-Za-z0-9]{8,32}$/.test(s);
}

export function cleanDisplayName(s) {
  const v = String(s ?? "")
    .replace(/[\u0000-\u001f\u007f<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);
  return v || null;
}

/** Only what a visitor should see: no private notes, grading notes or price sources. */
export function publicCard(card, showValues) {
  const c = {
    id: card.id,
    entry: card.entry,
    name: card.name,
    pokemon: card.pokemon,
    type: card.type,
    set: card.set,
    number: card.number,
    rarity: card.rarity,
    variant: card.variant,
    language: card.language,
    condition: card.condition,
    qty: card.qty,
    page: card.page,
    slot: card.slot,
    image: card.image,
    note: "",
    psaNote: "",
    source: "",
    priced: "",
    value: 0,
    psa8: null,
    psa9: null,
    psa10: null,
  };
  if (showValues) {
    c.value = card.value;
    c.psa8 = card.psa8;
    c.psa9 = card.psa9;
    c.psa10 = card.psa10;
    c.priced = card.priced;
  }
  return c;
}

/** Load a shared binder by its link. Returns null when the link doesn't exist or sharing is off. */
export async function loadSharedBinder(slug, { withPhotos = true } = {}) {
  if (!validSlug(slug)) return null;
  const db = supabaseAdmin();
  const { data: owner, error } = await db
    .from("profiles")
    .select("id, display_name, currency, share_enabled, share_show_values")
    .eq("share_slug", slug)
    .maybeSingle();
  if (error) throw new HttpError(500, "Couldn't load that binder.");
  if (!owner || !owner.share_enabled) return null;

  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error: e } = await db
      .from("cards")
      .select("*")
      .eq("user_id", owner.id)
      .order("entry_no", { ascending: true })
      .range(from, from + 999);
    if (e) throw new HttpError(500, "Couldn't load that binder.");
    rows.push(...data);
    if (data.length < 1000) break;
  }
  const showValues = owner.share_show_values !== false;
  const cards = rows.map((r) => publicCard(rowToCard(r), showValues));

  const photos = {};
  if (withPhotos) {
    const paths = cards.filter((c) => c.image?.startsWith("storage:")).map((c) => c.image.slice(8));
    for (let i = 0; i < paths.length; i += 100) {
      const { data } = await db.storage.from("card-photos").createSignedUrls(paths.slice(i, i + 100), 60 * 60 * 6);
      for (const d of data || []) if (d.signedUrl && !d.error) photos[d.path] = d.signedUrl;
    }
  }

  const count = cards.reduce((s, c) => s + c.qty, 0);
  const total = showValues ? Math.round(cards.reduce((s, c) => s + c.value * c.qty, 0) * 100) / 100 : null;
  return {
    owner: { name: owner.display_name || "A collector", currency: owner.currency || "USD" },
    showValues,
    stats: { cards: count, pockets: cards.length, total },
    cards,
    photos,
  };
}

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Put link-preview tags for a shared binder into the app's index.html. */
export function injectMeta(html, { title, description, url, image }) {
  const tags = [
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${esc(process.env.VITE_APP_NAME || "Collector's Binder")}" />`,
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(description)}" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    `<meta property="og:image" content="${esc(image)}" />`,
    `<meta name="twitter:card" content="summary" />`,
    `<meta name="twitter:title" content="${esc(title)}" />`,
    `<meta name="twitter:description" content="${esc(description)}" />`,
    `<meta name="twitter:image" content="${esc(image)}" />`,
  ].join("\n    ");
  return html
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${esc(description)}" />`)
    .replace("</head>", `    ${tags}\n  </head>`);
}

