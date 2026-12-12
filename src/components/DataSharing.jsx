import { useEffect, useRef, useState } from "react";
import Modal from "./Modal.jsx";
import {
  APP_VERSION, BLANK_STARTER, CURRENCIES, HAS_SEED, blankTemplatePayload, embedSeedPhotos,
  exportPayload, makeJSONFile, parseImport, stats as statsOf, today,
} from "../lib/collection.js";
import { storageEstimate } from "../lib/storage.js";

const RESET_WORD = "RESET";

const mb = (n) => (n / (1024 * 1024)).toFixed(n > 10 * 1024 * 1024 ? 0 : 1) + " MB";

export default function DataSharing({
  open, onClose, state, fmt, persisted, saveTarget,
  onReset, onRestoreSeed, onImport, onCurrency, onSaveFile, notify,
}) {
  const [view, setView] = useState("main");
  const [typed, setTyped] = useState("");
  const [embed, setEmbed] = useState(true);
  const [prepared, setPrepared] = useState(null);
  const [preparing, setPreparing] = useState(false);
  const [incoming, setIncoming] = useState(null);
  const [importErr, setImportErr] = useState("");
  const [estimate, setEstimate] = useState(null);
  const fileRef = useRef(null);

  useEffect(() => {
    if (open) {
      setView("main");
      setTyped("");
      setPrepared(null);
      setIncoming(null);
      setImportErr("");
      storageEstimate().then(setEstimate);
    }
  }, [open]);

  const s = statsOf(state.cards);
  const back = () => {
    setView("main");
    setTyped("");
  };

  const prepareExport = async () => {
    setPreparing(true);
    try {
      const cards = embed ? await embedSeedPhotos(state.cards) : state.cards;
      const made = makeJSONFile(exportPayload(state, cards), `pokedex-binder-${today()}.json`);
      setPrepared(made);
      setView("exportReady");
    } finally {
      setPreparing(false);
    }
  };

  const exportTemplate = () => {
    const { file } = makeJSONFile(blankTemplatePayload(state.currency), "pokedex-binder-blank-template.json");
    onSaveFile(file);
  };

  const pickImport = () => {
    setImportErr("");
    fileRef.current?.click();
  };

  const onFile = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      if (file.size > 60 * 1024 * 1024) throw new Error("That file is too large to import.");
      const parsed = parseImport(await file.text());
      setIncoming({ ...parsed, name: file.name, stats: statsOf(parsed.cards) });
      setView("importPreview");
    } catch (x) {
      setImportErr(x.message || "That file couldn't be imported.");
    }
  };

  const backupButton = (
    <button type="button" className="btn" onClick={prepareExport} disabled={preparing || !state.cards.length}>
      {preparing ? "Preparing backup…" : "Export a backup first"}
    </button>
  );

  let title = "Data & Sharing";
  let body = null;

  if (view === "main") {
    body = (
      <>
        <section className="ds-card">
          <h3>This binder</h3>
          <p>
            <b>{s.unique}</b> pockets · <b>{s.count}</b> cards · <b>{fmt(s.total)}</b> est. value
          </p>
          <p className="fine">
            Saved on this device{saveTarget === "localstorage" ? " (basic storage)" : ""}
            {persisted ? ", protected from automatic clean-up" : ""}.
            {estimate && estimate.quota ? ` Using ${mb(estimate.usage)} of ${mb(estimate.quota)}.` : ""} Last change{" "}
            {new Date(state.updatedAt).toLocaleString()}.
          </p>
          <label className="inline">
            Currency
            <select value={state.currency} onChange={(e) => onCurrency(e.target.value)}>
              {(CURRENCIES.includes(state.currency) ? CURRENCIES : [state.currency, ...CURRENCIES]).map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        </section>

        <section className="ds-card">
          <h3>Export / Import JSON</h3>
          <p className="fine">Move your binder between devices, keep a backup, or hand someone an empty one.</p>
          <label className="check">
            <input type="checkbox" checked={embed} onChange={(e) => setEmbed(e.target.checked)} />
            <span>Include card photos in my export (bigger file, opens on any copy of the app)</span>
          </label>
          <div className="btn-col">
            <button type="button" className="btn primary" onClick={prepareExport} disabled={preparing || !state.cards.length}>
              {preparing ? "Preparing…" : "Export my binder"}
            </button>
            <button type="button" className="btn" onClick={exportTemplate}>
              Export blank template
            </button>
            <button type="button" className="btn" onClick={pickImport}>
              Import JSON file…
            </button>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={onFile} />
          </div>
          {importErr && (
            <p className="form-err" role="alert">
              {importErr}
            </p>
          )}
        </section>

        <section className="ds-card">
          <h3>Sample collection</h3>
          {HAS_SEED ? (
            <>
              <p className="fine">
                Load the sample collection that comes with this app. It replaces what's in the binder now.
              </p>
              <button type="button" className="btn" onClick={() => setView("confirmSeed")}>
                Load sample collection
              </button>
            </>
          ) : (
            <p className="fine">
              This is a blank starter build, so it has no sample collection. Import a binder JSON to load a collection.
            </p>
          )}
        </section>

        <section className="ds-card danger-zone">
          <h3>Start fresh</h3>
          <p className="fine">Clear every card, owned count, photo and note, leaving a clean, empty binder.</p>
          <button type="button" className="btn danger-outline" onClick={() => setView("confirmReset")}>
            Reset to blank binder
          </button>
        </section>

        <p className="fine center">
          Version {APP_VERSION} · {BLANK_STARTER ? "Blank starter build" : "Personal build"}
        </p>
      </>
    );
  }

  if (view === "confirmReset") {
    title = "Reset to a blank binder?";
    body = (
      <div className="confirm-box">
        <p>
          This permanently clears <b>{s.unique}</b> pockets ({fmt(s.total)} est. value) from this device. Any cards,
          edits, notes and photos you added will be gone unless you export them first.
        </p>
        {state.cards.length > 0 && backupButton}
        <label className="full">
          <span>
            Type <b>{RESET_WORD}</b> to confirm
          </span>
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck="false"
          />
        </label>
        <div className="btn-row">
          <button type="button" className="btn" onClick={back}>
            Cancel
          </button>
          <button
            type="button"
            className="btn danger"
            disabled={typed.trim().toUpperCase() !== RESET_WORD}
            onClick={() => {
              onReset();
              notify("Binder reset. Every pocket is empty.");
              onClose();
            }}
          >
            Clear binder
          </button>
        </div>
      </div>
    );
  }

  if (view === "confirmSeed") {
    title = "Load the sample collection?";
    body = (
      <div className="confirm-box">
        <p>
          This replaces the <b>{s.unique}</b> pockets in the binder now with the sample collection. Your current cards
          will be lost unless you export them first.
        </p>
        {state.cards.length > 0 && backupButton}
        <div className="btn-row">
          <button type="button" className="btn" onClick={back}>
            Cancel
          </button>
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              onRestoreSeed();
              notify("Sample collection loaded.");
              onClose();
            }}
          >
            Load sample collection
          </button>
        </div>
      </div>
    );
  }

  if (view === "importPreview" && incoming) {
    title = "Import this file?";
    body = (
      <div className="confirm-box">
        <p>
          <b>{incoming.name}</b>
          <br />
          {incoming.stats.unique === 0
            ? "An empty binder template."
            : `${incoming.stats.unique} pockets · ${incoming.stats.count} cards · ${fmt(incoming.stats.total)} est. value`}
          {incoming.currency && incoming.currency !== state.currency ? ` (in ${incoming.currency})` : ""}
        </p>
        <p className="fine">
          “Replace” swaps the whole binder for this file. “Add to my binder” keeps your cards and puts the imported ones
          in the next empty pockets.
        </p>
        <div className="btn-col">
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              onImport(incoming.cards, incoming.currency, "replace");
              notify(incoming.cards.length ? `Imported ${incoming.cards.length} cards.` : "Loaded an empty binder.");
              onClose();
            }}
          >
            Replace my binder
          </button>
          {incoming.cards.length > 0 && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                onImport(incoming.cards, null, "merge");
                notify(`Added ${incoming.cards.length} cards.`);
                onClose();
              }}
            >
              Add to my binder
            </button>
          )}
          <button type="button" className="btn" onClick={back}>
            Cancel
          </button>
        </div>
      </div>
    );
  }

  if (view === "exportReady" && prepared) {
    title = "Your export is ready";
    body = (
      <div className="confirm-box">
        <p>
          <b>{prepared.file.name}</b> · {mb(prepared.size)}
        </p>
        <p className="fine">
          On a phone, choose “Save to Files”, Google Drive, AirDrop or email from the share sheet. Open it on another
          device with Data &amp; Sharing → Import JSON.
        </p>
        <div className="btn-row">
          <button type="button" className="btn" onClick={back}>
            Back
          </button>
          <button
            type="button"
            className="btn primary"
            onClick={async () => {
              const r = await onSaveFile(prepared.file);
              if (r !== "cancelled") notify("Export saved.");
            }}
          >
            Save or share file
          </button>
        </div>
      </div>
    );
  }

  return (
    <Modal open={open} onClose={onClose} title={title}>
      <div className="ds">{body}</div>
    </Modal>
  );
}
