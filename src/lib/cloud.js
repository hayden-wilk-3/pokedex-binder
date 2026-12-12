// Everything that talks to Supabase or the /api functions lives here.
import { supabase } from "./supabase.js";
import { normalizeCard } from "./collection.js";

const BUCKET = "card-photos";

export class CloudError extends Error {
  constructor(message, code, status) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function fail(error, fallback) {
  const msg = error?.message || "";
  if (msg.includes("FREE_LIMIT")) throw new CloudError("The free plan holds 15 cards.", "FREE_LIMIT");
  if (/jwt|session|not signed in/i.test(msg)) throw new CloudError("Your session has expired. Please sign in again.", "AUTH");
  if (/failed to fetch|network/i.test(msg)) throw new CloudError("You're offline or the server can't be reached.", "NETWORK");
  throw new CloudError(fallback, "DB");
}

// ---------- Mapping between the app's card shape and database rows ----------

export function fromRow(r) {
  return {
    ...normalizeCard({
      id: r.id,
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
      value: r.value,
      psa8: r.psa8,
      psa9: r.psa9,
      psa10: r.psa10,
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
    }),
    id: r.id,
    entry: r.entry_no,
  };
}

function imageToPath(image) {
  if (!image) return null;
  if (image.startsWith("storage:")) return image.slice(8);
  if (image.startsWith("seed:") || image.startsWith("https://")) return image;
  return null; // data: URLs are uploaded before saving
}

function toRow(c) {
  return {
    name: c.name,
    pokemon: c.pokemon,
    type: c.type,
    set_name: c.set,
    number: c.number,
    rarity: c.rarity,
    variant: c.variant,
    language: c.language,
    condition: c.condition,
    qty: c.qty,
    value: c.value,
    psa8: c.psa8,
    psa9: c.psa9,
    psa10: c.psa10,
    psa_note: c.psaNote,
    priced: /^\d{4}-\d{2}-\d{2}$/.test(c.priced || "") ? c.priced : null,
    source: c.source,
    note: c.note,
    page: c.page || null,
    slot: c.slot || null,
    image_path: imageToPath(c.image),
  };
}

// ---------- Profile and cards ----------

export async function loadProfile(userId) {
  const { data, error } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
  if (error) fail(error, "Couldn't load your account.");
  return data;
}

export async function setCurrency(userId, currency) {
  const { error } = await supabase.from("profiles").update({ currency }).eq("id", userId);
  if (error) fail(error, "Couldn't save your currency.");
}

export async function loadCards(userId) {
  const out = [];
  const size = 1000;
  for (let from = 0; ; from += size) {
    const { data, error } = await supabase
      .from("cards")
      .select("*")
      .eq("user_id", userId)
      .order("entry_no", { ascending: true })
      .range(from, from + size - 1);
    if (error) fail(error, "Couldn't load your cards.");
    out.push(...data.map(fromRow));
    if (data.length < size) break;
  }
  return out;
}

function dataUrlToBlob(dataUrl) {
  const [head, body] = dataUrl.split(",");
  const mime = (head.match(/data:([^;]+)/) || [])[1] || "image/jpeg";
  const bin = atob(body);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export async function uploadPhoto(userId, dataUrl) {
  const blob = dataUrlToBlob(dataUrl);
  const ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
  const path = `${userId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, {
    contentType: blob.type,
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) fail(error, "Couldn't upload the photo.");
  return "storage:" + path;
}

async function removePhotos(paths) {
  const list = paths.filter(Boolean);
  if (!list.length) return;
  for (let i = 0; i < list.length; i += 500) {
    await supabase.storage.from(BUCKET).remove(list.slice(i, i + 500));
  }
}

/** Upload any picked photos, keep only images this user may use, and return a saveable card. */
async function prepareImage(userId, card) {
  const img = card.image;
  if (!img) return card;
  if (img.startsWith("data:image/")) return { ...card, image: await uploadPhoto(userId, img) };
  if (img.startsWith("storage:") && !img.slice(8).startsWith(userId + "/")) return { ...card, image: null };
  return card;
}

export async function insertCards(userId, cards) {
  const prepared = [];
  for (const c of cards) prepared.push(await prepareImage(userId, c));
  const out = [];
  for (let i = 0; i < prepared.length; i += 200) {
    const rows = prepared.slice(i, i + 200).map((c) => ({ ...toRow(c), user_id: userId }));
    const { data, error } = await supabase.from("cards").insert(rows).select("*");
    if (error) {
      await removePhotos(prepared.slice(i).map((c) => imageToPath(c.image)).filter((p) => p && p.startsWith(userId + "/")));
      fail(error, "Couldn't save the cards.");
    }
    out.push(...data.map(fromRow));
  }
  return out;
}

export async function updateCard(userId, card, previousImage) {
  const prepared = await prepareImage(userId, card);
  const { data, error } = await supabase.from("cards").update(toRow(prepared)).eq("id", card.id).select("*").single();
  if (error) fail(error, "Couldn't save that card.");
  if (previousImage && previousImage !== prepared.image && previousImage.startsWith("storage:")) {
    await removePhotos([previousImage.slice(8)]);
  }
  return fromRow(data);
}

export async function setQty(cardId, qty) {
  const { data, error } = await supabase.from("cards").update({ qty }).eq("id", cardId).select("*").single();
  if (error) fail(error, "Couldn't update the count.");
  return fromRow(data);
}

export async function deleteCard(card) {
  const { error } = await supabase.from("cards").delete().eq("id", card.id);
  if (error) fail(error, "Couldn't remove that card.");
  if (card.image?.startsWith("storage:")) await removePhotos([card.image.slice(8)]);
}

export async function deleteAllCards(userId) {
  const { error } = await supabase.from("cards").delete().eq("user_id", userId);
  if (error) fail(error, "Couldn't clear your binder.");
  for (let round = 0; round < 50; round++) {
    const { data } = await supabase.storage.from(BUCKET).list(userId, { limit: 1000 });
    const paths = (data || []).filter((f) => f.id).map((f) => `${userId}/${f.name}`);
    if (!paths.length) break;
    await removePhotos(paths);
  }
}

export async function signPhotoUrls(paths) {
  const unique = [...new Set(paths)].filter(Boolean);
  const out = {};
  for (let i = 0; i < unique.length; i += 100) {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(unique.slice(i, i + 100), 60 * 60 * 6);
    if (error) continue;
    for (const d of data || []) if (d.signedUrl && !d.error) out[d.path] = d.signedUrl;
  }
  return out;
}

export async function loadHistory(cardId) {
  const { data, error } = await supabase
    .from("price_history")
    .select("value, currency, source, recorded_at")
    .eq("card_id", cardId)
    .order("recorded_at", { ascending: false })
    .limit(12);
  if (error) return [];
  return data;
}

// ---------- Server endpoints ----------

async function authHeader() {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  return token ? { authorization: `Bearer ${token}` } : {};
}

export async function api(path, { method = "GET", body } = {}) {
  let res;
  try {
    res = await fetch(`/api/${path}`, {
      method,
      headers: { ...(await authHeader()), ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new CloudError("You're offline or the server can't be reached.", "NETWORK");
  }
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = {};
  }
  if (!res.ok) throw new CloudError(data.error || `Request failed (${res.status}).`, res.status === 402 ? "PRO" : "API", res.status);
  return data;
}

export async function downloadExport(format) {
  let res;
  try {
    res = await fetch(`/api/export?format=${format}`, { headers: await authHeader() });
  } catch {
    throw new CloudError("You're offline or the server can't be reached.", "NETWORK");
  }
  if (!res.ok) {
    let msg = "Export failed.";
    try {
      msg = (await res.json()).error || msg;
    } catch {
      /* ignore */
    }
    throw new CloudError(msg, res.status === 402 ? "PRO" : "API", res.status);
  }
  const blob = await res.blob();
  const disp = res.headers.get("content-disposition") || "";
  const name = (disp.match(/filename="([^"]+)"/) || [])[1] || `binder.${format}`;
  return { blob, name };
}
