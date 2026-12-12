import { BLANK_STARTER } from "../lib/collection.js";

export default function Cover({ stats, fmt, currency, capacity, onOpen, onData, onAdd }) {
  const filledPct = capacity ? Math.min(100, (stats.unique / capacity) * 100) : 0;
  const empty = stats.unique === 0;
  return (
    <section className="cover" aria-label="Binder cover">
      <div className="emblem" aria-hidden="true">
        <span className="emblem-card" />
        <span className="emblem-card back" />
      </div>
      <h1>{BLANK_STARTER ? "Pokédex Binder" : "Pokédex Collector's Binder"}</h1>
      <p className="cover-sub">Currency: {currency}</p>

      <div className="stats">
        <div className="stat">
          <b>{stats.count}</b>
          <span>Total cards</span>
        </div>
        <div className="stat">
          <b>{fmt(stats.total)}</b>
          <span>Total est. value</span>
        </div>
        <div className="stat">
          <b>{stats.best ? `${stats.best.name} · ${fmt(stats.best.value)}` : "None yet"}</b>
          <span>Most valuable</span>
        </div>
        <div className="stat">
          <b>
            {stats.unique} of {capacity}
          </b>
          <span>Pockets filled</span>
        </div>
      </div>

      <div
        className="bar"
        role="progressbar"
        aria-label="Binder completion"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(filledPct)}
      >
        <i style={{ width: filledPct + "%" }} />
      </div>

      <div className="cover-actions">
        <button type="button" className="clasp" onClick={onOpen}>
          Open binder
        </button>
        {empty && (
          <button type="button" className="clasp alt" onClick={onAdd}>
            Add first card
          </button>
        )}
        <button type="button" className="cover-link" onClick={onData}>
          Data &amp; Sharing
        </button>
      </div>
    </section>
  );
}
