import { useEffect, useRef, useState } from "react";
import Modal from "./Modal.jsx";
import { CONDITIONS, TYPES, emptyCard, normalizeCard, photoToDataURL, today } from "../lib/collection.js";
import { useImage } from "../lib/images.js";

const toInput = (v) => (v === null || v === undefined ? "" : String(v));

export default function CardForm({ open, card, onCancel, onSave, saving = false }) {
  const resolve = useImage();
  const [f, setF] = useState(() => card || emptyCard());
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const editing = Boolean(card);

  useEffect(() => {
    if (open) {
      setF(card ? { ...card } : emptyCard());
      setErr("");
    }
  }, [open, card]);

  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const setValue = (e) => setF((s) => ({ ...s, value: e.target.value, priced: today() }));

  const onPhoto = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    setErr("");
    try {
      const url = await photoToDataURL(file);
      setF((s) => ({ ...s, image: url }));
    } catch (x) {
      setErr(x.message || "That photo couldn't be read.");
    } finally {
      setBusy(false);
    }
  };

  const submit = (e) => {
    e.preventDefault();
    if (!String(f.name || "").trim()) {
      setErr("Give the card a name.");
      return;
    }
    const clean = normalizeCard({ ...f, name: String(f.name).trim() });
    if (card) {
      clean.id = card.id;
      clean.entry = card.entry;
      clean.page = card.page;
      clean.slot = card.slot;
    }
    onSave(clean);
  };

  const conditions = CONDITIONS.includes(f.condition) || !f.condition ? CONDITIONS : [f.condition, ...CONDITIONS];
  const preview = resolve(f.image);

  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={editing ? `Edit ${card.name}` : "Add a card"}
      footer={
        <div className="btn-row">
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" form="card-form" className="btn primary" disabled={busy || saving}>
            {saving ? "Saving…" : editing ? "Save changes" : "Add to binder"}
          </button>
        </div>
      }
    >
      <form id="card-form" className="form" onSubmit={submit} noValidate>
        <div className="photo-row">
          <div className="photo-preview" aria-hidden={!preview}>
            {preview ? <img src={preview} alt="Card photo preview" /> : <span>No photo</span>}
          </div>
          <div className="photo-actions">
            <button type="button" className="btn" onClick={() => fileRef.current?.click()} disabled={busy}>
              {busy ? "Reading photo…" : preview ? "Change photo" : "Add photo"}
            </button>
            {preview && (
              <button type="button" className="btn ghost-btn" onClick={() => setF((s) => ({ ...s, image: null }))}>
                Remove photo
              </button>
            )}
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={onPhoto} />
          </div>
        </div>

        <label className="full">
          Card name *
          <input value={toInput(f.name)} onChange={set("name")} placeholder="e.g. Pikachu EX" autoComplete="off" required />
        </label>
        <label>
          Pokémon
          <input value={toInput(f.pokemon)} onChange={set("pokemon")} autoComplete="off" />
        </label>
        <label>
          Type
          <select value={f.type} onChange={set("type")}>
            {TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label>
          Set
          <input value={toInput(f.set)} onChange={set("set")} placeholder="e.g. XY Flashfire" autoComplete="off" />
        </label>
        <label>
          Number
          <input value={toInput(f.number)} onChange={set("number")} placeholder="e.g. 108/106" autoComplete="off" />
        </label>
        <label>
          Rarity
          <input value={toInput(f.rarity)} onChange={set("rarity")} autoComplete="off" />
        </label>
        <label>
          Variant / finish
          <input value={toInput(f.variant)} onChange={set("variant")} placeholder="Holo, Reverse Holo, Full Art…" autoComplete="off" />
        </label>
        <label>
          Language
          <input value={toInput(f.language)} onChange={set("language")} autoComplete="off" />
        </label>
        <label>
          Condition
          <select value={f.condition} onChange={set("condition")}>
            {conditions.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Quantity
          <input type="number" inputMode="numeric" min="0" step="1" value={toInput(f.qty)} onChange={set("qty")} />
        </label>
        <label>
          Value each (raw)
          <input type="number" inputMode="decimal" min="0" step="0.01" value={toInput(f.value)} onChange={setValue} />
        </label>
        <label>
          PSA 8
          <input type="number" inputMode="decimal" min="0" step="0.01" value={toInput(f.psa8)} onChange={set("psa8")} />
        </label>
        <label>
          PSA 9
          <input type="number" inputMode="decimal" min="0" step="0.01" value={toInput(f.psa9)} onChange={set("psa9")} />
        </label>
        <label>
          PSA 10
          <input type="number" inputMode="decimal" min="0" step="0.01" value={toInput(f.psa10)} onChange={set("psa10")} />
        </label>
        <label>
          Last priced
          <input type="date" value={toInput(f.priced)} onChange={set("priced")} />
        </label>
        <label className="full">
          Price source
          <input value={toInput(f.source)} onChange={set("source")} placeholder="TCGplayer, PriceCharting, eBay sold…" autoComplete="off" />
        </label>
        <label className="full">
          Pokédex note
          <textarea rows="3" value={toInput(f.note)} onChange={set("note")} placeholder="How you got it, why it's cool…" />
        </label>
        <label className="full">
          Grading / pricing note
          <textarea rows="2" value={toInput(f.psaNote)} onChange={set("psaNote")} />
        </label>

        {err && (
          <p className="form-err full" role="alert">
            {err}
          </p>
        )}
        {!editing && <p className="fine full">New cards go in the next empty pocket.</p>}
      </form>
    </Modal>
  );
}
