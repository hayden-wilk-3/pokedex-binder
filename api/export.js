// GET /api/export?format=json|csv   (Pro only)
// Returns the signed-in user's binder as a downloadable file.
import { HttpError, fetchAllCards, handle, requirePro, requireUser, rowToCard } from "./_lib/server.js";

const CSV_COLUMNS = [
  ["entry", "Entry #"], ["name", "Card name"], ["pokemon", "Pokémon"], ["type", "Type"], ["set", "Set"],
  ["number", "Number"], ["rarity", "Rarity"], ["variant", "Variant"], ["language", "Language"],
  ["condition", "Condition"], ["qty", "Quantity"], ["value", "Value each"], ["total", "Value total"],
  ["psa8", "PSA 8"], ["psa9", "PSA 9"], ["psa10", "PSA 10"], ["priced", "Last priced"], ["source", "Price source"],
  ["note", "Pokédex note"], ["psaNote", "Grading note"], ["page", "Page"], ["slot", "Slot"],
];

function csvCell(v) {
  if (v === null || v === undefined) return "";
  let s = String(v);
  // Stop spreadsheet apps from treating text as a formula.
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const today = () => new Date().toISOString().slice(0, 10);

export const GET = handle(async (request) => {
  const user = await requireUser(request);
  const profile = await requirePro(user.id);
  const format = new URL(request.url).searchParams.get("format") || "json";
  if (format !== "json" && format !== "csv") throw new HttpError(400, "Format must be json or csv.");

  const cards = (await fetchAllCards(user.id)).map(rowToCard);
  const total = Math.round(cards.reduce((s, c) => s + c.value * c.qty, 0) * 100) / 100;

  if (format === "csv") {
    const lines = [CSV_COLUMNS.map(([, h]) => csvCell(h)).join(",")];
    for (const c of cards) {
      const row = { ...c, total: Math.round(c.value * c.qty * 100) / 100 };
      lines.push(CSV_COLUMNS.map(([k]) => csvCell(row[k])).join(","));
    }
    return new Response("﻿" + lines.join("\r\n") + "\r\n", {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="binder-${today()}.csv"`,
        "cache-control": "no-store",
      },
    });
  }

  const payload = {
    app: "pokedex-binder",
    schema: 1,
    kind: "binder",
    exportedAt: new Date().toISOString(),
    currency: profile.currency,
    totals: { cards: cards.reduce((s, c) => s + c.qty, 0), pockets: cards.length, estimatedValue: total },
    cards,
  };
  return new Response(JSON.stringify(payload, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="binder-${today()}.json"`,
      "cache-control": "no-store",
    },
  });
});
