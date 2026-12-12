import { useEffect, useMemo, useState } from "react";
import Binder from "./Binder.jsx";
import CardDetail from "./CardDetail.jsx";
import { makeFormatter, stats as statsOf } from "../lib/collection.js";
import { ImageContext, resolveWith } from "../lib/images.js";
import { APP_NAME } from "../lib/config.js";

/** Read-only view of someone's shared binder at /b/<link>. */
export default function PublicBinder({ slug, signedIn, onStart, onMine }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("all");
  const [query, setQuery] = useState("");
  const [inspectId, setInspectId] = useState(null);

  useEffect(() => {
    let alive = true;
    fetch(`/api/binder?slug=${encodeURIComponent(slug)}`)
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(body.error || "This binder couldn't be loaded.");
        return body;
      })
      .then((b) => alive && setData(b))
      .catch((e) => alive && setError(e.message || "This binder couldn't be loaded."));
    return () => {
      alive = false;
    };
  }, [slug]);

  useEffect(() => {
    if (data) document.title = `${data.owner.name}'s binder · ${APP_NAME}`;
  }, [data]);

  const fmt = useMemo(() => makeFormatter(data?.owner.currency || "USD"), [data?.owner.currency]);
  const resolve = useMemo(() => resolveWith(data?.photos || {}), [data?.photos]);
  const cards = data?.cards || [];
  const s = useMemo(() => statsOf(cards), [cards]);

  if (error) {
    return (
      <section className="cover" aria-labelledby="pb-title">
        <h1 id="pb-title">Binder not found</h1>
        <p className="cover-sub lead">{error}</p>
        <div className="cover-actions">
          <button type="button" className="clasp" onClick={signedIn ? onMine : onStart}>
            {signedIn ? "Go to my binder" : "Start your own binder free"}
          </button>
        </div>
      </section>
    );
  }

  if (!data) {
    return (
      <div className="boot" role="status">
        <div className="emblem small" aria-hidden="true">
          <span className="emblem-card" />
          <span className="emblem-card back" />
        </div>
        Opening the binder…
      </div>
    );
  }

  const inspected = cards.find((c) => c.id === inspectId) || null;
  const owner = data.owner.name;

  return (
    <ImageContext.Provider value={resolve}>
      <div className="wrap open">
        <div className="public-head">
          <h1>{owner === "A collector" ? "A collector's binder" : `${owner}'s binder`}</h1>
          <p>
            {data.stats.cards} cards
            {data.showValues && data.stats.total != null ? ` · ${fmt(data.stats.total)} est. value` : ""}
          </p>
        </div>
        <Binder
          readOnly
          hideValues={!data.showValues}
          cards={cards}
          stats={s}
          fmt={fmt}
          tab={tab}
          setTab={setTab}
          query={query}
          setQuery={setQuery}
          onInspect={setInspectId}
          onClose={signedIn ? onMine : onStart}
          closeLabel={signedIn ? "My binder" : "Exit"}
          banner={
            !signedIn ? (
              <div className="preview-banner">
                <span>Track your own cards free with {APP_NAME}.</span>
                <button type="button" className="btn primary small" onClick={onStart}>
                  Start mine
                </button>
              </div>
            ) : null
          }
        />
        <CardDetail readOnly hideValues={!data.showValues} card={inspected} fmt={fmt} onClose={() => setInspectId(null)} />
      </div>
    </ImageContext.Provider>
  );
}
