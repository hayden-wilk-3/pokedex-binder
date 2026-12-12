import { useRef, useState } from "react";
import { APP_ID, SCHEMA_VERSION, parseImport } from "../lib/collection.js";

/** First launch on a device: start empty, load the sample collection, or bring in a backup. */
export default function Welcome({ sampleCount, onBlank, onSample, onImport }) {
  const fileRef = useRef(null);
  const [err, setErr] = useState("");

  const onFile = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    setErr("");
    try {
      if (file.size > 60 * 1024 * 1024) throw new Error("That file is too large to import.");
      const parsed = parseImport(await file.text());
      onImport({
        app: APP_ID,
        schema: SCHEMA_VERSION,
        currency: parsed.currency || "USD",
        origin: "import",
        updatedAt: new Date().toISOString(),
        cards: parsed.cards,
      });
    } catch (x) {
      setErr(x.message || "That file couldn't be imported.");
    }
  };

  return (
    <section className="cover welcome" aria-labelledby="welcome-title">
      <div className="emblem" aria-hidden="true">
        <span className="emblem-card" />
        <span className="emblem-card back" />
      </div>
      <h1 id="welcome-title">Pokédex Collector's Binder</h1>
      <p className="cover-sub">
        Catalogue your Pokémon cards, their condition and what they're worth. Everything stays on this device and works
        offline.
      </p>

      <div className="welcome-choices">
        <button type="button" className="choice" onClick={onBlank}>
          <b>Start an empty binder</b>
          <span>Add your own cards with photos, prices and notes.</span>
        </button>
        <button type="button" className="choice" onClick={onSample}>
          <b>Load the sample collection</b>
          <span>Browse a real binder of {sampleCount} cards. You can clear it any time in Data &amp; Sharing.</span>
        </button>
      </div>

      <button type="button" className="cover-link" onClick={() => fileRef.current?.click()}>
        I have a backup file to import
      </button>
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={onFile} />
      {err && (
        <p className="welcome-err" role="alert">
          {err}
        </p>
      )}
    </section>
  );
}
