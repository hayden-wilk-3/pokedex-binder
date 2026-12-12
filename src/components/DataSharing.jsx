import { useEffect, useRef, useState } from "react";
import Modal from "./Modal.jsx";
import {
  APP_VERSION, CURRENCIES, HAS_SEED, blankTemplatePayload, embedPhotos, makeJSONFile, parseImport,
  stats as statsOf,
} from "../lib/collection.js";
import { downloadExport } from "../lib/cloud.js";
import { FREE_CARD_LIMIT } from "../lib/config.js";
import { useImage } from "../lib/images.js";

const mb = (n) => (n / (1024 * 1024)).toFixed(1) + " MB";

function planText(profile) {
  if (!profile) return "";
  if (profile.lifetime) return "Pro · Lifetime";
  if (profile.is_pro && profile.pro_plan === "monthly") {
    const end = profile.current_period_end ? new Date(profile.current_period_end).toLocaleDateString() : null;
    return `Pro · Monthly${end ? ` (renews or ends ${end})` : ""}`;
  }
  if (profile.subscription_status === "past_due" || profile.subscription_status === "unpaid") {
    return "Free · your last payment didn't go through";
  }
  return "Free";
}

export default function DataSharing({
  open, onClose, email, profile, cards, fmt, notify, onSaveFile,
  onCurrency, onImport, onReset, onLoadSample, onRefreshAll, onUpgrade, onManage, onSignOut, onDeleteAccount, onShare,
}) {
  const resolve = useImage();
  const isPro = Boolean(profile?.is_pro);
  const [view, setView] = useState("main");
  const [typed, setTyped] = useState("");
  const [embed, setEmbed] = useState(true);
  const [prepared, setPrepared] = useState(null);
  const [busy, setBusy] = useState("");
  const [incoming, setIncoming] = useState(null);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState("");
  const fileRef = useRef(null);

  useEffect(() => {
    if (open) {
      setView("main");
      setTyped("");
      setPrepared(null);
      setIncoming(null);
      setError("");
      setProgress("");
      setBusy("");
    }
  }, [open]);

  const s = statsOf(cards);
  const back = () => {
    setView("main");
    setTyped("");
    setError("");
  };

  const run = async (key, fn) => {
    setBusy(key);
    setError("");
    try {
      await fn();
    } catch (e) {
      if (e?.code === "PRO") onUpgrade("export");
      else setError(e?.message || "Something went wrong.");
    } finally {
      setBusy("");
    }
  };

  const exportJSON = () =>
    run("json", async () => {
      if (!isPro) return onUpgrade("export");
      const { blob, name } = await downloadExport("json");
      let payload = JSON.parse(await blob.text());
      if (embed) payload = { ...payload, cards: await embedPhotos(payload.cards, resolve) };
      setPrepared(makeJSONFile(payload, name));
      setView("exportReady");
    });

  const exportCSV = () =>
    run("csv", async () => {
      if (!isPro) return onUpgrade("export");
      const { blob, name } = await downloadExport("csv");
      setPrepared({ file: new File([blob], name, { type: "text/csv" }), size: blob.size });
      setView("exportReady");
    });

  const exportTemplate = () => {
    const { file } = makeJSONFile(blankTemplatePayload(profile?.currency || "USD"), "binder-blank-template.json");
    onSaveFile(file);
  };

  const onFile = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    setError("");
    try {
      if (file.size > 60 * 1024 * 1024) throw new Error("That file is too large to import.");
      const parsed = parseImport(await file.text());
      setIncoming({ ...parsed, name: file.name, stats: statsOf(parsed.cards) });
      setView("importPreview");
    } catch (x) {
      setError(x.message || "That file couldn't be imported.");
    }
  };

  const doImport = (mode) =>
    run("import", async () => {
      const after = mode === "replace" ? incoming.cards.length : cards.length + incoming.cards.length;
      if (!isPro && after > FREE_CARD_LIMIT) return onUpgrade("import");
      await onImport(incoming.cards, mode);
      notify(`Imported ${incoming.cards.length} cards.`);
      onClose();
    });

  const refreshAll = () =>
    run("prices", async () => {
      if (!isPro) return onUpgrade("prices");
      const summary = await onRefreshAll((done, total) => setProgress(`Checked ${done} of ${total} cards…`));
      setProgress(summary);
    });

  const backupButton = isPro ? (
    <button type="button" className="btn" onClick={exportJSON} disabled={Boolean(busy) || !cards.length}>
      {busy === "json" ? "Preparing backup…" : "Export a backup first"}
    </button>
  ) : null;

  let title = "Account & Data";
  let body = null;

  if (view === "main") {
    body = (
      <>
        <section className="ds-card">
          <h3>Account</h3>
          <p className="acct-email">{email}</p>
          <p>
            <b>{planText(profile)}</b>
          </p>
          {!isPro && (
            <p className="fine">
              {cards.length} of {FREE_CARD_LIMIT} free pockets used.
            </p>
          )}
          <div className="btn-col">
            {!profile?.lifetime && (
              <button type="button" className="btn primary" onClick={() => onUpgrade("general")}>
                {isPro ? "Switch to lifetime" : "Go Pro"}
              </button>
            )}
            {profile?.stripe_customer_id && (
              <button type="button" className="btn" onClick={() => run("portal", onManage)} disabled={busy === "portal"}>
                {busy === "portal" ? "Opening…" : "Manage subscription & invoices"}
              </button>
            )}
            <button type="button" className="btn" onClick={onSignOut}>
              Sign out
            </button>
          </div>
        </section>

        {onShare && (
          <section className="ds-card">
            <h3>Share your binder</h3>
            <p className="fine">Get a read-only link to send to friends or post online. Free on every plan.</p>
            <button type="button" className="btn primary" onClick={onShare}>
              Share settings
            </button>
          </section>
        )}

        <section className="ds-card">
          <h3>This binder</h3>
          <p>
            <b>{s.unique}</b> pockets · <b>{s.count}</b> cards · <b>{fmt(s.total)}</b> est. value
          </p>
          <p className="fine">Saved to your account and synced to every device you sign in on.</p>
          <label className="inline">
            Currency
            <select value={profile?.currency || "USD"} onChange={(e) => onCurrency(e.target.value)}>
              {(CURRENCIES.includes(profile?.currency) ? CURRENCIES : [profile?.currency || "USD", ...CURRENCIES]).map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        </section>

        <section className="ds-card">
          <h3>
            Live market prices {!isPro && <span className="pro-chip">Pro</span>}
          </h3>
          <p className="fine">
            Update every English card's value from TCGplayer market prices and add it to the card's price history.
          </p>
          <button type="button" className="btn" onClick={refreshAll} disabled={Boolean(busy) || !cards.length}>
            {busy === "prices" ? "Refreshing…" : "Refresh all prices"}
          </button>
          {progress && (
            <p className="fine" role="status">
              {progress}
            </p>
          )}
        </section>

        <section className="ds-card">
          <h3>
            Export / Import {!isPro && <span className="pro-chip">Pro exports</span>}
          </h3>
          <label className="check">
            <input type="checkbox" checked={embed} onChange={(e) => setEmbed(e.target.checked)} />
            <span>Include card photos in JSON exports (bigger file, fully self-contained)</span>
          </label>
          <div className="btn-col">
            <button type="button" className="btn" onClick={exportJSON} disabled={Boolean(busy) || !cards.length}>
              {busy === "json" ? "Preparing…" : "Export binder (JSON)"}
            </button>
            <button type="button" className="btn" onClick={exportCSV} disabled={Boolean(busy) || !cards.length}>
              {busy === "csv" ? "Preparing…" : "Export spreadsheet (CSV)"}
            </button>
            <button type="button" className="btn" onClick={exportTemplate}>
              Export blank template
            </button>
            <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
              Import JSON file…
            </button>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={onFile} />
          </div>
        </section>

        {HAS_SEED && (
          <section className="ds-card">
            <h3>Sample collection</h3>
            <p className="fine">Add the sample binder's cards and photos to your account.</p>
            <button type="button" className="btn" onClick={() => (isPro ? setView("confirmSample") : onUpgrade("sample"))}>
              Add sample collection
            </button>
          </section>
        )}

        <section className="ds-card danger-zone">
          <h3>Danger zone</h3>
          <div className="btn-col">
            <button type="button" className="btn danger-outline" onClick={() => setView("confirmReset")} disabled={!cards.length}>
              Reset to blank binder
            </button>
            <button type="button" className="btn danger-outline" onClick={() => setView("confirmDelete")}>
              Delete account
            </button>
          </div>
        </section>

        {error && (
          <p className="form-err" role="alert">
            {error}
          </p>
        )}
        <p className="fine center">Version {APP_VERSION}</p>
      </>
    );
  }

  if (view === "confirmReset") {
    title = "Reset to a blank binder?";
    body = (
      <div className="confirm-box">
        <p>
          This permanently deletes all <b>{s.unique}</b> pockets ({fmt(s.total)} est. value), their photos and price
          history from your account on every device.
        </p>
        {backupButton}
        <label className="full">
          <span>
            Type <b>RESET</b> to confirm
          </span>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="characters" autoComplete="off" spellCheck="false" />
        </label>
        {error && <p className="form-err">{error}</p>}
        <div className="btn-row">
          <button type="button" className="btn" onClick={back}>
            Cancel
          </button>
          <button
            type="button"
            className="btn danger"
            disabled={typed.trim().toUpperCase() !== "RESET" || Boolean(busy)}
            onClick={() =>
              run("reset", async () => {
                await onReset();
                notify("Binder reset. Every pocket is empty.");
                onClose();
              })
            }
          >
            {busy === "reset" ? "Clearing…" : "Clear binder"}
          </button>
        </div>
      </div>
    );
  }

  if (view === "confirmSample") {
    title = "Add the sample collection?";
    body = (
      <div className="confirm-box">
        <p>This adds the sample cards after the ones already in your binder. Nothing you have now is changed.</p>
        {error && <p className="form-err">{error}</p>}
        <div className="btn-row">
          <button type="button" className="btn" onClick={back}>
            Cancel
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={Boolean(busy)}
            onClick={() =>
              run("sample", async () => {
                const n = await onLoadSample();
                notify(`Added ${n} sample cards.`);
                onClose();
              })
            }
          >
            {busy === "sample" ? "Adding…" : "Add sample cards"}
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
        </p>
        <p className="fine">
          “Replace” deletes your current cards first. “Add to my binder” keeps them and puts the imported cards in the next
          empty pockets.
        </p>
        {error && <p className="form-err">{error}</p>}
        <div className="btn-col">
          <button type="button" className="btn primary" onClick={() => doImport("replace")} disabled={Boolean(busy)}>
            {busy === "import" ? "Importing…" : "Replace my binder"}
          </button>
          {incoming.cards.length > 0 && (
            <button type="button" className="btn" onClick={() => doImport("merge")} disabled={Boolean(busy)}>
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
        <p className="fine">On a phone, choose Save to Files, Google Drive, AirDrop or email from the share sheet.</p>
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

  if (view === "confirmDelete") {
    title = "Delete your account?";
    body = (
      <div className="confirm-box">
        <p>
          This permanently deletes your login, all <b>{s.unique}</b> cards, photos and price history.
          {profile?.stripe_subscription_id ? " Your monthly subscription is cancelled immediately." : ""} This can't be
          undone.
        </p>
        {backupButton}
        <label className="full">
          <span>
            Type <b>DELETE</b> to confirm
          </span>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="characters" autoComplete="off" spellCheck="false" />
        </label>
        {error && <p className="form-err">{error}</p>}
        <div className="btn-row">
          <button type="button" className="btn" onClick={back}>
            Cancel
          </button>
          <button
            type="button"
            className="btn danger"
            disabled={typed.trim().toUpperCase() !== "DELETE" || Boolean(busy)}
            onClick={() => run("delete", onDeleteAccount)}
          >
            {busy === "delete" ? "Deleting…" : "Delete account"}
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

