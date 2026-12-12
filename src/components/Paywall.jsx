import { useEffect, useState } from "react";
import Modal from "./Modal.jsx";
import { api } from "../lib/cloud.js";
import { FREE_CARD_LIMIT } from "../lib/config.js";

const REASONS = {
  cards: `The free plan holds ${FREE_CARD_LIMIT} cards. Go Pro for an unlimited binder.`,
  export: "Exports to CSV and JSON are part of Pro.",
  prices: "Live market prices and price history are part of Pro.",
  sample: "Loading the full sample collection needs Pro, because it's more than the free plan holds.",
  import: `That import would take you past the ${FREE_CARD_LIMIT}-card free plan.`,
  general: "Unlock everything your binder can do.",
};

function money(p) {
  if (!p || typeof p.amount !== "number") return "";
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency: p.currency.toUpperCase() }).format(p.amount / 100);
  } catch {
    return `${(p.amount / 100).toFixed(2)} ${p.currency.toUpperCase()}`;
  }
}

export default function Paywall({ open, reason = "general", onClose, signedIn, onNeedAccount, profile }) {
  const [plans, setPlans] = useState(null);
  const [planErr, setPlanErr] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open || plans) return;
    api("plans")
      .then(setPlans)
      .catch(() => setPlanErr("Prices couldn't be loaded. You'll see the exact amount at checkout."));
  }, [open, plans]);

  useEffect(() => {
    if (open) {
      setError("");
      setBusy("");
    }
  }, [open]);

  const buy = async (plan) => {
    if (!signedIn) {
      onNeedAccount();
      return;
    }
    setBusy(plan);
    setError("");
    try {
      const { url } = await api("create-checkout-session", { method: "POST", body: { plan } });
      window.location.assign(url);
    } catch (e) {
      setError(e.message);
      setBusy("");
    }
  };

  const monthlyLabel = plans?.monthly
    ? `${money(plans.monthly)} / ${plans.monthly.intervalCount > 1 ? plans.monthly.intervalCount + " " : ""}${plans.monthly.interval || "month"}`
    : "Monthly";
  const lifetimeLabel = plans?.lifetime ? `${money(plans.lifetime)} once` : "One-time";
  const onMonthly = profile?.is_pro && profile?.pro_plan === "monthly";

  return (
    <Modal open={open} onClose={onClose} title="Go Pro">
      <div className="paywall">
        <p className="paywall-reason">{REASONS[reason] || REASONS.general}</p>
        <ul className="perks">
          <li>
            <b>Unlimited cards</b> in your binder (free plan: {FREE_CARD_LIMIT})
          </li>
          <li>
            <b>Live market prices</b> from TCGplayer, with a saved price history for every card
          </li>
          <li>
            <b>CSV and JSON exports</b> for spreadsheets, insurance lists and backups
          </li>
          <li>Cloud sync across all your devices stays free on every plan</li>
        </ul>

        <div className="plans">
          <button type="button" className="plan" onClick={() => buy("lifetime")} disabled={Boolean(busy)}>
            <span className="plan-tag">Best value</span>
            <b>Lifetime unlock</b>
            <span className="plan-price">{lifetimeLabel}</span>
            <span className="fine">Pay once, keep Pro forever.</span>
            {busy === "lifetime" && <span className="fine">Opening secure checkout…</span>}
          </button>
          <button type="button" className="plan" onClick={() => buy("monthly")} disabled={Boolean(busy) || onMonthly}>
            <b>Monthly</b>
            <span className="plan-price">{monthlyLabel}</span>
            <span className="fine">{onMonthly ? "You're on this plan." : "Cancel any time."}</span>
            {busy === "monthly" && <span className="fine">Opening secure checkout…</span>}
          </button>
        </div>

        {planErr && <p className="fine">{planErr}</p>}
        {error && (
          <p className="form-err" role="alert">
            {error}
          </p>
        )}
        <p className="fine center">
          Payments are handled by Stripe. We never see or store your card number.
          {!signedIn && " You'll create a free account first."}
        </p>
      </div>
    </Modal>
  );
}
