import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Cover, { Landing } from "./components/Cover.jsx";
import Binder from "./components/Binder.jsx";
import CardDetail from "./components/CardDetail.jsx";
import CardForm from "./components/CardForm.jsx";
import DataSharing from "./components/DataSharing.jsx";
import AuthScreen from "./components/AuthScreen.jsx";
import Paywall from "./components/Paywall.jsx";
import { Footer, LegalModal } from "./components/Legal.jsx";
import PublicBinder from "./components/PublicBinder.jsx";
import ShareSheet from "./components/ShareSheet.jsx";
import { SLOTS_PER_PAGE, makeFormatter, saveFile, seedState, stats as statsOf } from "./lib/collection.js";
import { CONFIGURED, FREE_CARD_LIMIT } from "./lib/config.js";
import { ImageContext, resolveWith } from "./lib/images.js";
import { CONFIG_ERROR, checkSupabase, supabase } from "./lib/supabase.js";
import * as cloud from "./lib/cloud.js";

const PRICE_BATCH = 20;
const SIGN_TTL_MS = 5 * 60 * 60 * 1000;

function useToast() {
  const [toast, setToast] = useState(null);
  const timer = useRef(null);
  const notify = useCallback((text) => {
    clearTimeout(timer.current);
    setToast(text);
    timer.current = setTimeout(() => setToast(null), 3600);
  }, []);
  return [toast, notify];
}

export default function App() {
  const [session, setSession] = useState(undefined); // undefined while checking
  const [recovery, setRecovery] = useState(false);
  const [screen, setScreen] = useState("landing"); // landing | signin | signup | preview
  const [profile, setProfile] = useState(null);
  const [cards, setCards] = useState(null);
  const [loadErr, setLoadErr] = useState("");
  const [signed, setSigned] = useState({});
  const signedAt = useRef(0);
  const attempted = useRef(new Set());
  const [resignTick, setResignTick] = useState(0);
  const [isOpen, setIsOpen] = useState(() => sessionStorage.getItem("binder-open") === "1");
  const [tab, setTab] = useState("all");
  const [query, setQuery] = useState("");
  const [inspectId, setInspectId] = useState(null);
  const [form, setForm] = useState({ open: false, id: null });
  const [saving, setSaving] = useState(false);
  const [dataOpen, setDataOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [publicSlug, setPublicSlug] = useState(() => {
    const m = window.location.pathname.match(/^\/b\/([A-Za-z0-9]{8,32})\/?$/);
    return m ? m[1] : null;
  });
  const [paywall, setPaywall] = useState({ open: false, reason: "general" });
  const [legal, setLegal] = useState(null);
  const [toast, notify] = useToast();
  const [dbProblem, setDbProblem] = useState(CONFIG_ERROR);

  useEffect(() => {
    if (CONFIG_ERROR || !supabase) return;
    checkSupabase().then(setDbProblem);
  }, []);

  const userId = session?.user?.id || null;
  const isPro = Boolean(profile?.is_pro);

  // ---------- Session ----------
  useEffect(() => {
    if (!supabase) {
      setSession(null);
      return;
    }
    supabase.auth.getSession().then(({ data }) => setSession(data.session || null));
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s || null);
      if (event === "PASSWORD_RECOVERY") setRecovery(true);
      if (event === "SIGNED_OUT") {
        setProfile(null);
        setCards(null);
        setSigned({});
        attempted.current = new Set();
        signedAt.current = 0;
        setIsOpen(false);
        setScreen("landing");
        setDataOpen(false);
        setInspectId(null);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    sessionStorage.setItem("binder-open", isOpen ? "1" : "0");
  }, [isOpen]);

  // ---------- Load the signed-in user's binder ----------
  const loadAll = useCallback(async () => {
    if (!userId) return;
    setLoadErr("");
    try {
      const [p, c] = await Promise.all([cloud.loadProfile(userId), cloud.loadCards(userId)]);
      setProfile(p);
      setCards(c);
    } catch (e) {
      setLoadErr(e.message || "Couldn't load your binder.");
    }
  }, [userId]);

  useEffect(() => {
    if (userId) loadAll();
  }, [userId, loadAll]);

  // ---------- Private photo links ----------
  useEffect(() => {
    if (!cards || !userId) return;
    const stale = Date.now() - signedAt.current > SIGN_TTL_MS;
    if (stale) attempted.current = new Set();
    const paths = cards
      .map((c) => c.image)
      .filter((i) => i && i.startsWith("storage:"))
      .map((i) => i.slice(8))
      .filter((p) => !attempted.current.has(p));
    if (!paths.length) return;
    paths.forEach((p) => attempted.current.add(p));
    if (stale) signedAt.current = Date.now();
    cloud.signPhotoUrls(paths).then((map) => setSigned((cur) => ({ ...(stale ? {} : cur), ...map })));
  }, [cards, userId, resignTick]);

  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "visible" && Date.now() - signedAt.current > SIGN_TTL_MS) setResignTick((t) => t + 1);
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  // ---------- Returning from Stripe ----------
  useEffect(() => {
    if (!userId) return;
    const params = new URLSearchParams(window.location.search);
    const checkout = params.get("checkout");
    const portal = params.get("portal");
    if (!checkout && !portal) return;
    window.history.replaceState(null, "", "/");
    if (checkout === "cancelled") {
      notify("Checkout cancelled. You haven't been charged.");
      return;
    }
    if (portal) {
      cloud.loadProfile(userId).then(setProfile).catch(() => {});
      return;
    }
    notify("Payment received. Unlocking Pro…");
    let tries = 0;
    let stop = false;
    const poll = async () => {
      if (stop) return;
      tries++;
      try {
        const p = await cloud.loadProfile(userId);
        setProfile(p);
        if (p?.is_pro) {
          notify("You're Pro. Enjoy the unlimited binder!");
          return;
        }
      } catch {
        /* keep trying */
      }
      if (tries < 20) setTimeout(poll, 2000);
      else notify("Payment received. Pro will switch on in a moment; refresh if it doesn't.");
    };
    poll();
    return () => {
      stop = true;
    };
  }, [userId, notify]);

  // ---------- Derived ----------
  const preview = !userId && screen === "preview";
  const shownCards = useMemo(() => (preview ? seedState().cards : cards || []), [preview, cards]);
  const fmt = useMemo(() => makeFormatter(profile?.currency || "USD"), [profile?.currency]);
  const s = useMemo(() => statsOf(shownCards), [shownCards]);
  const capacity = useMemo(() => {
    const maxPage = shownCards.reduce((m, c) => Math.max(m, c.page || 0), 0);
    return Math.max(2, Math.ceil((maxPage + 1) / 2) * 2) * SLOTS_PER_PAGE;
  }, [shownCards]);
  const resolve = useMemo(() => resolveWith(signed), [signed]);

  const upgrade = useCallback((reason) => setPaywall({ open: true, reason }), []);

  const fail = useCallback(
    (e, reason = "cards") => {
      if (e?.code === "FREE_LIMIT" || e?.code === "PRO") upgrade(reason);
      else if (e?.code === "AUTH") supabase?.auth.signOut();
      else notify(e?.message || "Something went wrong.");
    },
    [notify, upgrade]
  );

  // ---------- Card actions ----------
  const editing = form.id && cards ? cards.find((c) => c.id === form.id) || null : null;

  const openAdd = () => {
    if (!isPro && (cards?.length || 0) >= FREE_CARD_LIMIT) {
      upgrade("cards");
      return;
    }
    setForm({ open: true, id: null });
  };

  const saveCard = async (card) => {
    setSaving(true);
    try {
      if (editing) {
        const saved = await cloud.updateCard(userId, card, editing.image);
        setCards((cs) => cs.map((c) => (c.id === saved.id ? saved : c)));
        notify(`Saved ${saved.name}.`);
      } else {
        const [saved] = await cloud.insertCards(userId, [{ ...card, page: null, slot: null }]);
        setCards((cs) => [...cs, saved]);
        notify(`Added ${saved.name}.`);
        setIsOpen(true);
      }
      setForm({ open: false, id: null });
    } catch (e) {
      fail(e, "cards");
    } finally {
      setSaving(false);
    }
  };

  const changeQty = async (card, qty) => {
    const q = Math.max(0, qty);
    setCards((cs) => cs.map((c) => (c.id === card.id ? { ...c, qty: q } : c)));
    try {
      await cloud.setQty(card.id, q);
    } catch (e) {
      setCards((cs) => cs.map((c) => (c.id === card.id ? { ...c, qty: card.qty } : c)));
      fail(e);
    }
  };

  const removeCard = async (card) => {
    try {
      await cloud.deleteCard(card);
      setCards((cs) => cs.filter((c) => c.id !== card.id));
      setInspectId(null);
      notify(`Removed ${card.name}.`);
    } catch (e) {
      fail(e);
    }
  };

  const applyPriceResults = (results) => {
    const updated = new Map(results.filter((r) => r.status === "ok" && r.card).map((r) => [r.card.id, r.card]));
    if (updated.size) {
      setCards((cs) =>
        cs.map((c) => {
          const u = updated.get(c.id);
          return u ? { ...c, value: u.value, priced: u.priced, source: u.source } : c;
        })
      );
    }
  };

  const refreshPrice = async (card) => {
    try {
      const { results } = await cloud.api("refresh-prices", { method: "POST", body: { cardIds: [card.id] } });
      applyPriceResults(results);
      const r = results[0];
      if (!r) return "That card couldn't be found.";
      if (r.status === "ok") return `Now ${fmt(r.value)} (was ${fmt(r.previous)}). Matched ${r.matched}.`;
      return r.reason || "No price found.";
    } catch (e) {
      if (e.code === "PRO") upgrade("prices");
      return e.message;
    }
  };

  const refreshAll = async (onProgress) => {
    const ids = cards.filter((c) => !c.language || c.language.toLowerCase().startsWith("en")).map((c) => c.id);
    let ok = 0;
    let missed = 0;
    let done = 0;
    for (let i = 0; i < ids.length; i += PRICE_BATCH) {
      const { results } = await cloud.api("refresh-prices", { method: "POST", body: { cardIds: ids.slice(i, i + PRICE_BATCH) } });
      applyPriceResults(results);
      ok += results.filter((r) => r.status === "ok").length;
      missed += results.filter((r) => r.status !== "ok").length;
      done = Math.min(ids.length, i + PRICE_BATCH);
      onProgress(done, ids.length);
      if (results.some((r) => r.status === "error" && /busy/i.test(r.reason || ""))) {
        return `Updated ${ok} cards. The price service is busy, so try the rest in a minute.`;
      }
    }
    const skipped = cards.length - ids.length;
    return `Updated ${ok} card${ok === 1 ? "" : "s"}${missed ? `, ${missed} had no exact match` : ""}${
      skipped ? `, ${skipped} non-English card${skipped === 1 ? "" : "s"} skipped` : ""
    }.`;
  };

  const importCards = async (incoming, mode) => {
    if (mode === "replace") await cloud.deleteAllCards(userId);
    await cloud.insertCards(
      userId,
      mode === "merge" ? incoming.map((c) => ({ ...c, page: null, slot: null })) : incoming
    );
    setCards(await cloud.loadCards(userId));
    setIsOpen(true);
  };

  const loadSample = async () => {
    const added = await cloud.insertCards(
      userId,
      seedState().cards.map((c) => ({ ...c, page: null, slot: null }))
    );
    setCards((cs) => [...cs, ...added]);
    setIsOpen(true);
    return added.length;
  };

  const manage = async () => {
    const { url } = await cloud.api("create-portal-session", { method: "POST" });
    window.location.assign(url);
  };

  const deleteAccount = async () => {
    await cloud.api("delete-account", { method: "POST", body: { confirm: "DELETE" } });
    setDataOpen(false);
    await supabase.auth.signOut();
    notify("Your account and binder have been deleted.");
  };

  // ---------- Render ----------
  const footer = <Footer onShow={setLegal} />;
  const shared = (
    <>
      <LegalModal which={legal} onClose={() => setLegal(null)} />
      <Paywall
        open={paywall.open}
        reason={paywall.reason}
        onClose={() => setPaywall((p) => ({ ...p, open: false }))}
        signedIn={Boolean(userId)}
        profile={profile}
        onNeedAccount={() => {
          setPaywall((p) => ({ ...p, open: false }));
          setScreen("signup");
        }}
      />
      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </>
  );

  if (publicSlug) {
    const leave = (target) => {
      window.history.pushState(null, "", "/");
      setPublicSlug(null);
      setScreen(target);
    };
    return (
      <div className="wrap">
        <PublicBinder
          slug={publicSlug}
          signedIn={Boolean(userId)}
          onStart={() => leave("signup")}
          onMine={() => {
            leave("landing");
            setIsOpen(true);
          }}
        />
        {footer}
        {shared}
      </div>
    );
  }

  if (session === undefined || (userId && !cards && !loadErr)) {
    return (
      <div className="boot" role="status">
        <div className="emblem small" aria-hidden="true">
          <span className="emblem-card" />
          <span className="emblem-card back" />
        </div>
        Opening your binder…
      </div>
    );
  }

  if (recovery) {
    return (
      <div className="wrap">
        <AuthScreen initialMode="reset" onShowLegal={setLegal} />
        <div className="center">
          <button type="button" className="link-btn" onClick={() => setRecovery(false)}>
            Continue to my binder
          </button>
        </div>
        {footer}
        {shared}
      </div>
    );
  }

  if (!userId) {
    if (screen === "signin" || screen === "signup") {
      return (
        <div className="wrap">
          <AuthScreen key={screen} initialMode={screen} onBack={() => setScreen("landing")} onShowLegal={setLegal} />
          {footer}
          {shared}
        </div>
      );
    }
    if (screen === "preview") {
      const inspected = shownCards.find((c) => c.id === inspectId) || null;
      return (
        <ImageContext.Provider value={resolve}>
          <div className="wrap open">
            <Binder
              readOnly
              cards={shownCards}
              stats={s}
              fmt={fmt}
              tab={tab}
              setTab={setTab}
              query={query}
              setQuery={setQuery}
              onInspect={setInspectId}
              onClose={() => setScreen("landing")}
              banner={
                <div className="preview-banner">
                  <span>You're previewing a sample binder.</span>
                  <button type="button" className="btn primary small" onClick={() => setScreen("signup")}>
                    Start mine free
                  </button>
                </div>
              }
            />
            <CardDetail readOnly card={inspected} fmt={fmt} onClose={() => setInspectId(null)} />
            {footer}
            {shared}
          </div>
        </ImageContext.Provider>
      );
    }
    return (
      <div className="wrap">
        <Landing
          configured={CONFIGURED && !CONFIG_ERROR}
          problem={dbProblem}
          onSignUp={() => setScreen("signup")}
          onSignIn={() => setScreen("signin")}
          onPreview={() => {
            setTab("all");
            setQuery("");
            setScreen("preview");
          }}
        />
        {footer}
        {shared}
      </div>
    );
  }

  if (loadErr) {
    return (
      <div className="wrap">
        <div className="boot" role="alert">
          <p>{loadErr}</p>
          <div className="btn-row">
            <button type="button" className="btn primary" onClick={loadAll}>
              Try again
            </button>
            <button type="button" className="btn" onClick={() => supabase.auth.signOut()}>
              Sign out
            </button>
          </div>
        </div>
        {footer}
        {shared}
      </div>
    );
  }

  const inspected = cards.find((c) => c.id === inspectId) || null;

  return (
    <ImageContext.Provider value={resolve}>
      <div className={"wrap" + (isOpen ? " open" : "")}>
        {!isOpen ? (
          <Cover
            stats={s}
            fmt={fmt}
            currency={profile?.currency || "USD"}
            capacity={capacity}
            isPro={isPro}
            onOpen={() => setIsOpen(true)}
            onData={() => setDataOpen(true)}
            onAdd={openAdd}
            onUpgrade={upgrade}
            onShare={() => setShareOpen(true)}
          />
        ) : (
          <Binder
            cards={cards}
            stats={s}
            fmt={fmt}
            tab={tab}
            setTab={setTab}
            query={query}
            setQuery={setQuery}
            onInspect={setInspectId}
            onAdd={openAdd}
            onData={() => setDataOpen(true)}
            onShare={() => setShareOpen(true)}
            onClose={() => setIsOpen(false)}
            banner={
              ["past_due", "unpaid"].includes(profile?.subscription_status) && !profile?.lifetime ? (
                <div className="preview-banner">
                  <span>Your last Pro payment didn't go through.</span>
                  <button
                    type="button"
                    className="btn primary small"
                    onClick={() => manage().catch((e) => notify(e.message))}
                  >
                    Update card
                  </button>
                </div>
              ) : !isPro && cards.length >= FREE_CARD_LIMIT - 3 ? (
                <div className="preview-banner">
                  <span>
                    {cards.length} of {FREE_CARD_LIMIT} free pockets used.
                  </span>
                  <button type="button" className="btn primary small" onClick={() => upgrade("cards")}>
                    Go Pro
                  </button>
                </div>
              ) : null
            }
          />
        )}

        <CardDetail
          card={form.open ? null : inspected}
          fmt={fmt}
          isPro={isPro}
          onClose={() => setInspectId(null)}
          onQty={changeQty}
          onEdit={(id) => setForm({ open: true, id })}
          onDelete={removeCard}
          onRefreshPrice={refreshPrice}
          loadHistory={cloud.loadHistory}
          onUpgrade={upgrade}
        />

        <CardForm
          open={form.open}
          card={editing}
          saving={saving}
          onCancel={() => setForm({ open: false, id: null })}
          onSave={saveCard}
        />

        <ShareSheet open={shareOpen} onClose={() => setShareOpen(false)} notify={notify} cardCount={cards.length} />

        <DataSharing
          open={dataOpen}
          onShare={() => {
            setDataOpen(false);
            setShareOpen(true);
          }}
          onClose={() => setDataOpen(false)}
          email={session.user.email}
          profile={profile}
          cards={cards}
          fmt={fmt}
          notify={notify}
          onSaveFile={saveFile}
          onCurrency={async (currency) => {
            try {
              await cloud.setCurrency(userId, currency);
              setProfile((p) => ({ ...p, currency }));
            } catch (e) {
              fail(e);
            }
          }}
          onImport={importCards}
          onReset={async () => {
            await cloud.deleteAllCards(userId);
            setCards([]);
            setInspectId(null);
            setQuery("");
          }}
          onLoadSample={loadSample}
          onRefreshAll={refreshAll}
          onUpgrade={(reason) => {
            setDataOpen(false);
            upgrade(reason);
          }}
          onManage={manage}
          onSignOut={() => supabase.auth.signOut()}
          onDeleteAccount={deleteAccount}
        />

        {footer}
        {shared}
      </div>
    </ImageContext.Provider>
  );
}
