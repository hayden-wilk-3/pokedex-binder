import { useEffect, useState } from "react";
import Modal from "./Modal.jsx";
import { api } from "../lib/cloud.js";
import { APP_NAME } from "../lib/config.js";

/** Owner's controls for the public, read-only binder link. Sharing is free on every plan. */
export default function ShareSheet({ open, onClose, notify, cardCount }) {
  const [s, setS] = useState(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [confirmNew, setConfirmNew] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError("");
    setConfirmNew(false);
    api("share")
      .then((v) => {
        setS(v);
        setName(v.displayName);
      })
      .catch((e) => setError(e.message));
  }, [open]);

  const save = async (patch, key) => {
    setBusy(key);
    setError("");
    try {
      const v = await api("share", { method: "POST", body: patch });
      setS(v);
      setName(v.displayName);
      return v;
    } catch (e) {
      setError(e.message);
      return null;
    } finally {
      setBusy("");
    }
  };

  const link = s?.slug ? `${window.location.origin}/b/${s.slug}` : "";
  const shareText = `Check out my Pokémon card binder on ${APP_NAME}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      notify("Link copied.");
    } catch {
      setError("Couldn't copy automatically. Press and hold the link to copy it.");
    }
  };

  const shareNative = async () => {
    try {
      await navigator.share({ title: `My binder · ${APP_NAME}`, text: shareText, url: link });
    } catch (e) {
      if (e?.name !== "AbortError") copy();
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Share your binder">
      <div className="ds share">
        {!s && !error && <p className="fine">Loading…</p>}
        {s && (
          <>
            <section className="ds-card">
              <label className="switch-row">
                <span>
                  <b>Public link</b>
                  <span className="fine block">
                    Anyone with the link can flip through your binder. They can't change anything or see your notes.
                  </span>
                </span>
                <input
                  type="checkbox"
                  role="switch"
                  checked={s.enabled}
                  disabled={busy === "toggle"}
                  onChange={(e) => save({ enabled: e.target.checked }, "toggle")}
                  aria-label="Public link"
                />
              </label>

              {s.enabled && link && (
                <>
                  <div className="link-box">
                    <input readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Your binder link" />
                  </div>
                  <div className="btn-row">
                    <button type="button" className="btn" onClick={copy}>
                      Copy link
                    </button>
                    {typeof navigator !== "undefined" && navigator.share && (
                      <button type="button" className="btn primary" onClick={shareNative}>
                        Share…
                      </button>
                    )}
                    <a className="btn link-as-btn" href={link} target="_blank" rel="noopener noreferrer">
                      Preview
                    </a>
                  </div>
                  {cardCount === 0 && <p className="fine">Your binder is empty. Add some cards before sharing.</p>}
                </>
              )}
            </section>

            <section className="ds-card">
              <label className="full">
                <span className="fine">Name shown on your binder</span>
                <div className="inline-input">
                  <input
                    value={name}
                    maxLength={40}
                    placeholder="e.g. Hayden"
                    onChange={(e) => setName(e.target.value)}
                    autoComplete="nickname"
                  />
                  <button
                    type="button"
                    className="btn"
                    disabled={busy === "name" || name.trim() === (s.displayName || "")}
                    onClick={async () => {
                      if (await save({ displayName: name }, "name")) notify("Name saved.");
                    }}
                  >
                    Save
                  </button>
                </div>
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={s.showValues}
                  disabled={busy === "values"}
                  onChange={(e) => save({ showValues: e.target.checked }, "values")}
                />
                <span>Show card values and total worth</span>
              </label>
            </section>

            {s.enabled && (
              <section className="ds-card">
                {!confirmNew ? (
                  <button type="button" className="btn danger-outline" onClick={() => setConfirmNew(true)}>
                    Make a new link
                  </button>
                ) : (
                  <div className="confirm-box">
                    <p>The current link will stop working for anyone you've sent it to.</p>
                    <div className="btn-row">
                      <button type="button" className="btn" onClick={() => setConfirmNew(false)}>
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="btn danger"
                        disabled={busy === "new"}
                        onClick={async () => {
                          if (await save({ newLink: true }, "new")) {
                            setConfirmNew(false);
                            notify("New link created.");
                          }
                        }}
                      >
                        Replace link
                      </button>
                    </div>
                  </div>
                )}
              </section>
            )}
          </>
        )}
        {error && (
          <p className="form-err" role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
