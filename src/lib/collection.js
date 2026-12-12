import { SEED_CARDS, SEED_CURRENCY, SEED_IMAGES, HAS_SEED } from "@seed";

export const SCHEMA_VERSION = 1;
export const APP_ID = "pokedex-binder";
export const SLOTS_PER_PAGE = 9;
export const BLANK_STARTER = typeof __BLANK_STARTER__ !== "undefined" && __BLANK_STARTER__;
export const APP_VERSION = typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "1.0.0";
export { HAS_SEED };

export const TYPES = [
  "Grass", "Fire", "Water", "Lightning", "Psychic", "Fighting",
  "Darkness", "Metal", "Dragon", "Fairy", "Colorless",
];

export const TYPE_COLORS = {
  Grass: "#9fd88a", Fire: "#f4a36a", Water: "#8fc3f0", Lightning: "#f6dc6a",
  Psychic: "#c9a0e0", Fighting: "#cf9a6a", Darkness: "#8a8aa0", Metal: "#bfc7d0",
  Dragon: "#d9b86a", Fairy: "#f0b5d0", Colorless: "#e5e0d4",
};

export const TYPE_ICON = {
  Grass: "🌿", Fire: "🔥", Water: "💧", Lightning: "⚡", Psychic: "🔮", Fighting: "👊",
  Darkness: "🌙", Metal: "⚙️", Dragon: "🐉", Fairy: "✨", Colorless: "⭐",
};

export const CONDITIONS = [
  "Mint", "Near Mint", "NM (assumed)", "Lightly Played", "Moderately Played",
  "Heavily Played", "Damaged", "Graded",
];

export const CURRENCIES = ["USD", "CAD", "EUR", "GBP", "JPY", "AUD", "KRW", "MXN"];

export const TABS = [
  { id: "all", label: "All cards" },
  { id: "type", label: "By type" },
  { id: "value", label: "High value" },
  { id: "set", label: "By set" },
];

export const CARD_FIELDS = [
  "id", "name", "pokemon", "type", "set", "number", "rarity", "variant", "language",
  "condition", "qty", "value", "psa8", "psa9", "psa10", "psaNote", "priced", "source",
  "note", "page", "slot", "image",
];

export const today = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

export function makeFormatter(currency) {
  let nf;
  try {
    nf = new Intl.NumberFormat(undefined, { style: "currency", currency: currency || "USD" });
  } catch {
    nf = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" });
  }
  return (n) => nf.format(Number(n) || 0);
}

const num = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : parseFloat(String(v).replace(/[^0-9.\-]/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
};

const str = (v, max = 2000) => (v === null || v === undefined ? "" : String(v).slice(0, max));

const SAFE_IMAGE = /^(seed:[A-Za-z0-9_-]{1,40}|data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+|https:\/\/[^\s"'<>]{1,2000})$/;

export function cleanImage(v) {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return SAFE_IMAGE.test(s) ? s : null;
}

export function resolveImage(image) {
  if (!image) return null;
  if (image.startsWith("seed:")) return SEED_IMAGES[image.slice(5)] || null;
  return image;
}

/** Coerce any card-like object into the full card schema. */
export function normalizeCard(raw, fallbackId) {
  const c = raw && typeof raw === "object" ? raw : {};
  const qty = Math.max(0, Math.min(9999, Math.round(Number(c.qty ?? c.quantity ?? 1)) || 0));
  const page = Math.round(Number(c.page)) || null;
  const slot = Math.round(Number(c.slot)) || null;
  return {
    id: str(c.id || fallbackId || "", 20),
    name: str(c.name, 120) || "Unnamed card",
    pokemon: str(c.pokemon, 120),
    type: TYPES.includes(c.type) ? c.type : "Colorless",
    set: str(c.set, 160),
    number: str(c.number, 40),
    rarity: str(c.rarity, 80),
    variant: str(c.variant, 120),
    language: str(c.language, 40) || "English",
    condition: str(c.condition, 60) || "Near Mint",
    qty: Number.isFinite(qty) ? qty : 1,
    value: num(c.value) ?? 0,
    psa8: num(c.psa8),
    psa9: num(c.psa9),
    psa10: num(c.psa10),
    psaNote: str(c.psaNote, 2000),
    priced: str(c.priced, 20),
    source: str(c.source, 300),
    note: str(c.note, 2000),
    page: page && page > 0 ? page : null,
    slot: slot && slot >= 1 && slot <= SLOTS_PER_PAGE ? slot : null,
    image: cleanImage(c.image),
  };
}

export function emptyCard() {
  const c = normalizeCard({ qty: 1, condition: "Near Mint", language: "English", priced: today() });
  c.name = "";
  return c;
}

export function nextId(cards) {
  const max = cards.reduce((m, c) => Math.max(m, parseInt(c.id, 10) || 0), 0);
  return String(max + 1).padStart(3, "0");
}

/** First empty pocket in binder order. */
export function nextSlot(cards) {
  const used = new Set(cards.filter((c) => c.page && c.slot).map((c) => (c.page - 1) * SLOTS_PER_PAGE + (c.slot - 1)));
  let i = 0;
  while (used.has(i)) i++;
  return { page: Math.floor(i / SLOTS_PER_PAGE) + 1, slot: (i % SLOTS_PER_PAGE) + 1 };
}

/** Give every card a unique id and a unique pocket, keeping existing placements where possible. */
export function repairCollection(cards) {
  const out = [];
  const ids = new Set();
  const pockets = new Set();
  for (const raw of cards) {
    const c = normalizeCard(raw);
    if (!c.id || ids.has(c.id)) c.id = nextId(out);
    while (ids.has(c.id)) c.id = String((parseInt(c.id, 10) || 0) + 1).padStart(3, "0");
    ids.add(c.id);
    const key = c.page && c.slot ? (c.page - 1) * SLOTS_PER_PAGE + (c.slot - 1) : null;
    if (key === null || pockets.has(key)) {
      c.page = null;
      c.slot = null;
    } else {
      pockets.add(key);
    }
    out.push(c);
  }
  for (const c of out) {
    if (!c.page || !c.slot) {
      const s = nextSlot(out.filter((x) => x.page && x.slot));
      c.page = s.page;
      c.slot = s.slot;
    }
  }
  return out;
}

export function stats(cards) {
  let count = 0;
  let total = 0;
  let best = null;
  for (const c of cards) {
    count += c.qty;
    total += c.value * c.qty;
    if (c.qty > 0 && (!best || c.value > best.value)) best = c;
  }
  return { count, total: Math.round(total * 100) / 100, best, unique: cards.length };
}

const coll = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export function matches(card, q) {
  if (!q) return true;
  const hay = [card.name, card.pokemon, card.set, card.number, card.rarity, card.variant, card.type, card.language, card.note, card.condition]
    .join(" ")
    .toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w));
}

/**
 * Returns a sparse array of pockets (index = (page-1)*9 + slot-1).
 * "All cards" keeps each card in its own pocket; other tabs and searches lay cards out in order.
 */
export function layoutPockets(cards, tab, query) {
  const filtered = cards.filter((c) => matches(c, query));
  if (tab === "all" && !query) {
    const map = [];
    for (const c of filtered) map[(c.page - 1) * SLOTS_PER_PAGE + (c.slot - 1)] = c;
    return map;
  }
  const seq = [...filtered];
  if (tab === "type") seq.sort((a, b) => coll.compare(a.type, b.type) || coll.compare(a.name, b.name));
  else if (tab === "value") seq.sort((a, b) => b.value * b.qty - a.value * a.qty || b.value - a.value);
  else if (tab === "set") seq.sort((a, b) => coll.compare(a.set, b.set) || coll.compare(a.number, b.number));
  else seq.sort((a, b) => (a.page - b.page) || (a.slot - b.slot));
  return seq;
}

// ---------- State, seed, import and export ----------

export function seedState() {
  return {
    app: APP_ID,
    schema: SCHEMA_VERSION,
    currency: SEED_CURRENCY,
    origin: "seed",
    updatedAt: new Date().toISOString(),
    cards: repairCollection(SEED_CARDS),
  };
}

export function blankState(currency = "USD") {
  return {
    app: APP_ID,
    schema: SCHEMA_VERSION,
    currency,
    origin: "blank",
    updatedAt: new Date().toISOString(),
    cards: [],
  };
}

export function initialState() {
  return BLANK_STARTER || !HAS_SEED ? blankState() : seedState();
}

export function exportPayload(state, cards) {
  return {
    app: APP_ID,
    schema: SCHEMA_VERSION,
    kind: "binder",
    exportedAt: new Date().toISOString(),
    currency: state.currency,
    totals: (() => {
      const s = stats(cards);
      return { cards: s.count, pockets: s.unique, estimatedValue: s.total };
    })(),
    cards,
  };
}

export function blankTemplatePayload(currency = "USD") {
  const example = normalizeCard({ id: "001", page: 1, slot: 1, qty: 1, priced: "" });
  for (const k of Object.keys(example)) {
    if (typeof example[k] === "string" && !["id", "type", "language", "condition"].includes(k)) example[k] = "";
  }
  example.name = "";
  example.value = 0;
  return {
    app: APP_ID,
    schema: SCHEMA_VERSION,
    kind: "template",
    exportedAt: new Date().toISOString(),
    currency,
    instructions:
      "A fresh, empty Pokédex binder. Import this file in Data & Sharing → Import JSON to start over, or copy cardTemplate into the cards list once per card. type must be one of: " +
      TYPES.join(", ") +
      ". image may be blank, a https:// link, or a data:image/... URL.",
    cardTemplate: example,
    cards: [],
  };
}

/** Parse an imported file. Throws an Error with a readable message when the file is unusable. */
export function parseImport(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("That file isn't valid JSON.");
  }
  const list = Array.isArray(data) ? data : Array.isArray(data?.cards) ? data.cards : null;
  if (!list) throw new Error("No \"cards\" list was found in that file.");
  if (list.length > 20000) throw new Error("That file has too many cards to import.");
  const currency = typeof data?.currency === "string" && /^[A-Z]{3}$/.test(data.currency) ? data.currency : null;
  const cards = repairCollection(list.filter((c) => c && typeof c === "object"));
  return { cards, currency, kind: data?.kind || (cards.length ? "binder" : "template") };
}

/** Append imported cards after the existing ones, with fresh ids and pockets. */
export function mergeCards(existing, incoming) {
  const out = [...existing];
  for (const c of incoming) {
    const id = nextId(out);
    const s = nextSlot(out);
    out.push({ ...c, id, page: s.page, slot: s.slot });
  }
  return out;
}

async function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** Replace seed:xxx photo references with embedded data URLs so an export works on any build. */
export async function embedSeedPhotos(cards) {
  const out = [];
  for (const c of cards) {
    if (c.image && c.image.startsWith("seed:")) {
      const url = resolveImage(c.image);
      if (url) {
        try {
          const res = await fetch(url);
          out.push({ ...c, image: await blobToDataURL(await res.blob()) });
          continue;
        } catch {
          /* keep the reference */
        }
      }
    }
    out.push(c);
  }
  return out;
}

/** Shrink a photo to binder size and return a JPEG data URL. */
export async function photoToDataURL(file, maxW = 520, maxH = 728) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("That photo couldn't be read. Try a JPEG or PNG."));
      i.src = url;
    });
    const scale = Math.min(1, maxW / img.naturalWidth, maxH / img.naturalHeight);
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL("image/jpeg", 0.8);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function makeJSONFile(payload, filename) {
  const text = JSON.stringify(payload, null, 2);
  return { file: new File([text], filename, { type: "application/json" }), size: text.length };
}

/**
 * Save a file. On phones this opens the share sheet (Save to Files, Drive, AirDrop, email...),
 * which is the reliable route inside an installed PWA; elsewhere it downloads.
 * Call it straight from a tap so the browser allows the share sheet.
 */
export async function saveFile(file) {
  const mobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (mobile && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: file.name });
      return "shared";
    } catch (e) {
      if (e && e.name === "AbortError") return "cancelled";
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return "downloaded";
}
