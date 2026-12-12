// POST /api/refresh-prices  { cardIds: string[] }   (Pro only, up to 20 cards per call)
// Looks up current TCGplayer market prices, saves them on the cards and records price history.
import { HttpError, env, handle, json, readJson, requirePro, requireUser, rowToCard, supabaseAdmin } from "./_lib/server.js";
import { lookupPrice } from "./_lib/prices.js";

const MAX_PER_CALL = 20;
const SOURCE = "TCGplayer market (via pokemontcg.io)";


export const POST = handle(async (request) => {
  const user = await requireUser(request);
  const profile = await requirePro(user.id);
  const { cardIds } = await readJson(request);
  if (!Array.isArray(cardIds) || !cardIds.length) throw new HttpError(400, "Choose at least one card.");
  if (cardIds.length > MAX_PER_CALL) throw new HttpError(400, `Refresh up to ${MAX_PER_CALL} cards at a time.`);
  if (profile.currency !== "USD") {
    throw new HttpError(400, "Live prices are in US dollars. Switch your currency to USD in Data & Sharing to use them.");
  }

  const db = supabaseAdmin();
  const { data: rows, error } = await db
    .from("cards")
    .select("*")
    .eq("user_id", user.id)
    .in("id", cardIds.map(String).slice(0, MAX_PER_CALL));
  if (error) throw new HttpError(500, "Couldn't load those cards.");

  const apiKey = env("POKEMONTCG_API_KEY", { optional: true });
  const today = new Date().toISOString().slice(0, 10);
  const results = [];

  for (const row of rows) {
    const card = rowToCard(row);
    let r;
    try {
      r = await lookupPrice(card, apiKey);
    } catch (e) {
      r = { status: "error", reason: e.busy ? e.message : "The price service didn't respond." };
      if (e.busy) {
        results.push({ id: card.id, ...r });
        break;
      }
    }
    if (r.status === "ok") {
      const { data: updated, error: upErr } = await db
        .from("cards")
        .update({ value: r.value, priced: today, source: SOURCE })
        .eq("id", card.id)
        .eq("user_id", user.id)
        .select("*")
        .single();
      if (upErr) {
        results.push({ id: card.id, status: "error", reason: "Couldn't save the new price." });
        continue;
      }
      await db.from("price_history").insert({
        card_id: card.id,
        user_id: user.id,
        value: r.value,
        currency: "USD",
        source: `${SOURCE}: ${r.matched} (${r.finish})`.slice(0, 300),
      });
      results.push({ id: card.id, status: "ok", value: r.value, previous: card.value, matched: r.matched, card: rowToCard(updated) });
    } else {
      results.push({ id: card.id, status: r.status, reason: r.reason });
    }
  }

  return json({ results });
});
