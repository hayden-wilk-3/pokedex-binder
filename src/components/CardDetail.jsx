import { useState } from "react";
import Modal from "./Modal.jsx";
import { resolveImage } from "../lib/collection.js";

export default function CardDetail({ card, fmt, onClose, onQty, onEdit, onDelete }) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const open = Boolean(card);
  const img = card ? resolveImage(card.image) : null;
  const g = (v) => (v === null || v === undefined || v === "" ? "—" : fmt(v));

  const close = () => {
    setConfirmDelete(false);
    onClose();
  };

  return (
    <Modal open={open} onClose={close} title={card ? card.name : ""}>
      {card && (
        <div className="detail">
          {img && <img className="dpic" src={img} alt={`${card.name} card`} />}
          <p className="detail-sub">
            {card.pokemon || "—"} · {card.type} · Entry #{card.id}
          </p>

          <div className="qty-row">
            <span>Owned</span>
            <div className="stepper">
              <button type="button" onClick={() => onQty(card.id, card.qty - 1)} disabled={card.qty <= 0} aria-label="One fewer">
                −
              </button>
              <output aria-live="polite">{card.qty}</output>
              <button type="button" onClick={() => onQty(card.id, card.qty + 1)} aria-label="One more">
                +
              </button>
            </div>
          </div>

          <dl>
            <dt>Set</dt>
            <dd>
              {card.set} {card.number}
            </dd>
            <dt>Rarity</dt>
            <dd>{card.rarity || "—"}</dd>
            <dt>Variant</dt>
            <dd>{card.variant || "—"}</dd>
            <dt>Language</dt>
            <dd>{card.language || "—"}</dd>
            <dt>Condition</dt>
            <dd>{card.condition || "—"}</dd>
            <dt>Value</dt>
            <dd>
              {fmt(card.value)} each · {fmt(card.value * card.qty)} total
            </dd>
            <dt>PSA 8</dt>
            <dd>{g(card.psa8)}</dd>
            <dt>PSA 9</dt>
            <dd>{g(card.psa9)}</dd>
            <dt>PSA 10</dt>
            <dd>{g(card.psa10)}</dd>
            <dt>Last priced</dt>
            <dd>
              {card.priced || "—"}
              {card.source ? ` (${card.source})` : ""}
            </dd>
            <dt>Pocket</dt>
            <dd>
              Page {card.page}, slot {card.slot}
            </dd>
          </dl>

          {card.note && <p className="note">{card.note}</p>}
          {card.psaNote && <p className="fine">{card.psaNote}</p>}

          {!confirmDelete ? (
            <div className="btn-row">
              <button type="button" className="btn" onClick={() => onEdit(card.id)}>
                Edit card
              </button>
              <button type="button" className="btn danger-outline" onClick={() => setConfirmDelete(true)}>
                Remove
              </button>
            </div>
          ) : (
            <div className="confirm-box" role="alertdialog" aria-label="Confirm removal">
              <p>
                Remove <b>{card.name}</b> from this binder? This can't be undone unless you have an export.
              </p>
              <div className="btn-row">
                <button type="button" className="btn" onClick={() => setConfirmDelete(false)}>
                  Keep it
                </button>
                <button
                  type="button"
                  className="btn danger"
                  onClick={() => {
                    setConfirmDelete(false);
                    onDelete(card.id);
                  }}
                >
                  Remove card
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
