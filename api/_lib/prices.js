// Market price lookup using the Pokémon TCG API (https://pokemontcg.io), which carries TCGplayer
// market prices in USD for English-language cards.

const API = "https://api.pokemontcg.io/v2/cards";

const FINISH_ORDER = {
  reverse: ["reverseHolofoil", "holofoil", "normal"],
  first: ["1stEditionHolofoil", "1stEditionNormal", "holofoil", "normal"],
  holo: ["holofoil", "unlimitedHolofoil", "normal", "reverseHolofoil"],
  normal: ["normal", "holofoil", "unlimitedHolofoil", "reverseHolofoil"],
};

const clean = (s) => String(s || "").replace(/["\\]/g, " ").replace(/\s+/g, " ").trim();

/** "016/080" → "16", "XY124" → "XY124", "SVP 194" → "194" (falls back to the full text). */
export function numberCandidates(number) {
  const raw = clean(number).toUpperCase();
  if (!raw) return [];
  const left = raw.split("/")[0].trim();
  const out = new Set();
  if (/^\d+$/.test(left)) out.add(String(parseInt(left, 10)));
  else out.add(left.replace(/\s+/g, ""));
  const tail = left.match(/(\d+)$/);
  if (tail && /\s/.test(left)) out.add(String(parseInt(tail[1], 10)));
  return [...out];
}

/** The price database spells older EX/GX cards with a hyphen: "M Charizard EX" → "M Charizard-EX". */
export function nameCandidates(name) {
  const n = clean(name);
  const out = [n];
  const hyphen = n.replace(/\s+(EX|GX)$/, "-$1");
  if (hyphen !== n) out.push(hyphen);
  const spaced = n.replace(/-(EX|GX)$/, " $1");
  if (spaced !== n) out.push(spaced);
  return out;
}

function finishKey(variant) {
  const v = String(variant || "").toLowerCase();
  if (v.includes("reverse")) return "reverse";
  if (v.includes("1st")) return "first";
  if (/holo|full art|ex|gx|v\b|secret|rare|foil|break/.test(v)) return "holo";
  return "normal";
}

function words(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/\(.*?\)/g, " ")
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !["xy", "sv", "sm", "swsh", "bw", "set", "base", "the", "and", "series"].includes(w));
}

function setScore(card, setName) {
  const want = new Set(words(setName));
  if (!want.size) return 0;
  const have = words(`${card.set?.name} ${card.set?.series} ${card.set?.ptcgoCode}`);
  return have.filter((w) => want.has(w)).length;
}

export function pickPrice(apiCard, variant) {
  const prices = apiCard?.tcgplayer?.prices;
  if (!prices) return null;
  for (const key of FINISH_ORDER[finishKey(variant)]) {
    const p = prices[key];
    const v = p && (p.market ?? p.mid);
    if (typeof v === "number" && v > 0) return { value: Math.round(v * 100) / 100, finish: key, updatedAt: apiCard.tcgplayer.updatedAt };
  }
  for (const [key, p] of Object.entries(prices)) {
    const v = p && (p.market ?? p.mid);
    if (typeof v === "number" && v > 0) return { value: Math.round(v * 100) / 100, finish: key, updatedAt: apiCard.tcgplayer.updatedAt };
  }
  return null;
}

async function query(q, apiKey) {
  const url = `${API}?q=${encodeURIComponent(q)}&pageSize=25&select=id,name,number,set,tcgplayer`;
  const res = await fetch(url, { headers: apiKey ? { "X-Api-Key": apiKey } : {} });
  if (res.status === 429) throw Object.assign(new Error("Price service is busy. Try again in a minute."), { busy: true });
  if (!res.ok) throw new Error(`Price service error ${res.status}`);
  const body = await res.json();
  return Array.isArray(body.data) ? body.data : [];
}

/**
 * Look up one card. Returns { status: "ok", value, finish, matched } or { status, reason }.
 */
export async function lookupPrice(card, apiKey) {
  const lang = String(card.language || "English").toLowerCase();
  if (lang && !lang.startsWith("en")) {
    return { status: "unsupported", reason: "Live prices cover English cards only." };
  }
  const names = nameCandidates(card.name).filter(Boolean);
  if (!names.length) return { status: "nomatch", reason: "The card has no name." };

  let results = [];
  search: for (const name of names) {
    for (const num of numberCandidates(card.number)) {
      results = await query(`name:"${name}" number:"${num}"`, apiKey);
      if (results.length) break search;
    }
  }
  if (!results.length) {
    for (const name of names) {
      results = await query(`name:"${name}"`, apiKey);
      if (results.length) break;
    }
  }
  if (!results.length) return { status: "nomatch", reason: "No match found in the price database." };

  const nums = new Set(numberCandidates(card.number).map((n) => n.toUpperCase()));
  const ranked = results
    .map((r) => ({
      r,
      score:
        (nums.has(String(r.number).toUpperCase()) ? 10 : 0) +
        setScore(r, card.set) * 3 +
        (r.tcgplayer?.prices ? 1 : 0),
    }))
    .sort((a, b) => b.score - a.score);

  const best = ranked[0];
  if (nums.size && best.score < 10) {
    return { status: "nomatch", reason: "Couldn't find that exact card number." };
  }
  const price = pickPrice(best.r, card.variant);
  if (!price) return { status: "noprice", reason: "No market price is listed for this card." };
  return { status: "ok", ...price, matched: `${best.r.name} · ${best.r.set?.name} ${best.r.number}` };
}
