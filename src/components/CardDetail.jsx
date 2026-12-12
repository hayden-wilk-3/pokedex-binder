import { useEffect, useState } from "react";
import Modal from "./Modal.jsx";
import { useImage } from "../lib/images.js";

export default function CardDetail({
  card, fmt, onClose, onQty, onEdit, onDelete, readOnly = false, isPro = false,
  onRefreshPrice, loadHistory, onUpgrade, hideValues = false,
}) {
  const resolve = useImage();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [history, setHistory] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [priceMsg, setPriceMsg] = useState("");
  const open = Boolean(card);
  const img = card ? resolve(card.image) : null;
  const g = (v) => (v === null || v === undefined || v === "" ? "—" : fmt(v));
  const cardId = card?.id;
  const cardValue = card?.value;

  useEffect(() => {
    setPriceMsg("");
    setHistory([]);
  }, [cardId]);

  useEffect(() => {
    if (!cardId || readOnly || !isPro || !loadHistory) return;
    let alive = true;
    loadHistory(cardId).then((h) => alive && setHistory(h));
    return () => {
      alive = false;
    };
  }, [cardId, cardValue, readOnly, isPro, loadHistory]);

  const close = () => {
    setConfirmDelete(false);
    onClose();
  };

  const refresh = async () => {
    if (!isPro) {
      onUpgrade("prices");
      return;
    }
    setRefreshing(true);
    setPriceMsg("");
    try {
      setPriceMsg(await onRefreshPrice(card));
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <Modal open={open} onClose={close} title={card ? card.name : ""}>
      {card && (
        <div className="detail">
          {img && <img className="dpic" src={img} alt={`${card.name} card`} />}
          <p className="detail-sub">
            {card.pokemon || "—"} · {card.type}
            {card.entry ? ` · Entry #${String(card.entry).padStart(3, "0")}` : ""}
          </p>

          {!readOnly && (
            <div className="qty-row">
              <span>Owned</span>
              <div className="stepper">
                <button type="button" onClick={() => onQty(card, card.qty - 1)} disabled={card.qty <= 0} aria-label="One fewer">
                  −
                </button>
                <output aria-live="polite">{card.qty}</output>
                <button type="button" onClick={() => onQty(card, card.qty + 1)} aria-label="One more">
                  +
                </button>
              </div>
            </div>
          )}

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
            {readOnly && (
              <>
                <dt>Quantity</dt>
                <dd>{card.qty}</dd>
              </>
            )}
            {!hideValues && (
              <>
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
              </>
            )}
            <dt>Pocket</dt>
            <dd>
              Page {card.page}, slot {card.slot}
            </dd>
          </dl>

          {!readOnly && (
            <section className="price-box" aria-label="Market price tracking">
              <div className="price-box-head">
                <b>Market price</b>
                {!isPro && <span className="pro-chip">Pro</span>}
              </div>
              <button type="button" className="btn" onClick={refresh} disabled={refreshing}>
                {refreshing ? "Checking TCGplayer…" : isPro ? "Refresh market price" : "Unlock live prices"}
              </button>
              {priceMsg && (
                <p className="fine" role="status">
                  {priceMsg}
                </p>
              )}
              {isPro && history.length > 0 && (
                <ul className="history">
                  {history.map((h, i) => (
                    <li key={i}>
                      <span>{new Date(h.recorded_at).toLocaleDateString()}</span>
                      <b>{fmt(h.value)}</b>
                    </li>
                  ))}
                </ul>
              )}
              {isPro && history.length === 0 && (
                <p className="fine">Each refresh is saved here so you can watch the price move.</p>
              )}
            </section>
          )}

          {card.note && <p className="note">{card.note}</p>}
          {card.psaNote && <p className="fine">{card.psaNote}</p>}

          {!readOnly &&
            (!confirmDelete ? (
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
                  Remove <b>{card.name}</b> from your binder? This can't be undone.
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
                      onDelete(card);
                    }}
                  >
                    Remove card
                  </button>
                </div>
              </div>
            ))}
        </div>
      )}
    </Modal>
  );
}
