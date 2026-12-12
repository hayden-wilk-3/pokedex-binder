import { APP_NAME, FREE_CARD_LIMIT } from "../lib/config.js";
import { HAS_SEED } from "../lib/collection.js";
import { CONFIG_ERROR } from "../lib/supabase.js";

function Emblem() {
  return (
    <div className="emblem" aria-hidden="true">
      <span className="emblem-card" />
      <span className="emblem-card back" />
    </div>
  );
}

/** Landing page for visitors who aren't signed in. */
export function Landing({ onSignUp, onSignIn, onPreview, configured, problem }) {
  return (
    <section className="cover" aria-labelledby="landing-title">
      <Emblem />
      <h1 id="landing-title">{APP_NAME}</h1>
      <p className="cover-sub lead">
        A binder for your Pokémon cards that lives in your pocket. Catalogue every card with photos, condition and value,
        and pick up where you left off on any device.
      </p>
      <ul className="landing-points">
        <li>Free for your first {FREE_CARD_LIMIT} cards</li>
        <li>Private cloud sync across phone, tablet and computer</li>
        <li>Pro: unlimited cards, live TCGplayer prices, CSV/JSON export</li>
      </ul>
      <div className="cover-actions">
        <button type="button" className="clasp" onClick={onSignUp} disabled={!configured}>
          Create free account
        </button>
        <button type="button" className="clasp alt" onClick={onSignIn} disabled={!configured}>
          Sign in
        </button>
        {HAS_SEED && (
          <button type="button" className="cover-link" onClick={onPreview}>
            Preview a sample binder
          </button>
        )}
      </div>
      {(!configured || problem) && (
        <p className="welcome-err" role="alert">
          {!configured ? "This copy of the app isn't connected to its database yet. " : ""}
          {problem || CONFIG_ERROR}
        </p>
      )}
    </section>
  );
}

/** Closed-binder cover for a signed-in user. */
export default function Cover({ stats, fmt, currency, capacity, isPro, onOpen, onData, onAdd, onUpgrade, onShare }) {
  const filledPct = capacity ? Math.min(100, (stats.unique / capacity) * 100) : 0;
  const empty = stats.unique === 0;
  return (
    <section className="cover" aria-label="Binder cover">
      <Emblem />
      <h1>{APP_NAME}</h1>
      <p className="cover-sub">
        {isPro ? "Pro" : "Free plan"} · {currency}
      </p>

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
          <b>{isPro ? `${stats.unique} of ${capacity}` : `${stats.unique} of ${FREE_CARD_LIMIT}`}</b>
          <span>{isPro ? "Pockets filled" : "Free pockets used"}</span>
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
        {!isPro && (
          <button type="button" className="clasp alt" onClick={() => onUpgrade("general")}>
            Go Pro
          </button>
        )}
        <div className="cover-links">
          {!empty && onShare && (
            <button type="button" className="cover-link" onClick={onShare}>
              Share my binder
            </button>
          )}
          <button type="button" className="cover-link" onClick={onData}>
            Account &amp; Data
          </button>
        </div>
      </div>
    </section>
  );
}
