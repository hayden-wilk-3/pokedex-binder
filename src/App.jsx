import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Cover from "./components/Cover.jsx";
import Binder from "./components/Binder.jsx";
import CardDetail from "./components/CardDetail.jsx";
import CardForm from "./components/CardForm.jsx";
import DataSharing from "./components/DataSharing.jsx";
import Welcome from "./components/Welcome.jsx";
import {
  APP_ID, BLANK_STARTER, HAS_SEED, SCHEMA_VERSION, SLOTS_PER_PAGE, blankState, initialState, makeFormatter,
  mergeCards, nextId, nextSlot, repairCollection, saveFile, seedState, stats as statsOf,
} from "./lib/collection.js";
import { loadState, requestPersistence, saveState } from "./lib/storage.js";

function useToast() {
  const [toast, setToast] = useState(null);
  const timer = useRef(null);
  const notify = useCallback((text) => {
    clearTimeout(timer.current);
    setToast(text);
    timer.current = setTimeout(() => setToast(null), 3200);
  }, []);
  return [toast, notify];
}

function fromSaved(saved) {
  if (!saved || saved.app !== APP_ID || !Array.isArray(saved.cards)) return null;
  return {
    app: APP_ID,
    schema: SCHEMA_VERSION,
    currency: typeof saved.currency === "string" ? saved.currency : "USD",
    origin: saved.origin || "saved",
    updatedAt: saved.updatedAt || new Date().toISOString(),
    cards: repairCollection(saved.cards),
  };
}

export default function App() {
  const [state, setState] = useState(null);
  const [saveTarget, setSaveTarget] = useState("indexeddb");
  const [persisted, setPersisted] = useState(false);
  const [isOpen, setIsOpen] = useState(() => sessionStorage.getItem("binder-open") === "1");
  const [tab, setTab] = useState("all");
  const [query, setQuery] = useState("");
  const [inspectId, setInspectId] = useState(null);
  const [form, setForm] = useState({ open: false, id: null });
  const [dataOpen, setDataOpen] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [toast, notify] = useToast();
  const loaded = useRef(false);

  // Load the saved binder; seed it only when this device has never saved one.
  useEffect(() => {
    let alive = true;
    (async () => {
      const saved = fromSaved(await loadState());
      if (!alive) return;
      if (saved) {
        setState(saved);
        loaded.current = true;
      } else if (HAS_SEED && !BLANK_STARTER) {
        // First visit on this device: let the person choose an empty binder or the sample collection.
        setChoosing(true);
      } else {
        const fresh = initialState();
        setState(fresh);
        setSaveTarget(await saveState(fresh));
        loaded.current = true;
      }
      setPersisted(await requestPersistence());
    })();
    return () => {
      alive = false;
    };
  }, [notify]);

  // Save every change (lightly debounced).
  useEffect(() => {
    if (!state || !loaded.current) return;
    const t = setTimeout(() => {
      saveState(state)
        .then(setSaveTarget)
        .catch(() => notify("Couldn't save on this device. Export a backup to be safe."));
    }, 250);
    return () => clearTimeout(t);
  }, [state, notify]);

  useEffect(() => {
    sessionStorage.setItem("binder-open", isOpen ? "1" : "0");
  }, [isOpen]);

  const update = useCallback((fn) => {
    setState((s) => {
      const next = fn(s);
      return next === s ? s : { ...next, updatedAt: new Date().toISOString() };
    });
  }, []);

  const fmt = useMemo(() => makeFormatter(state?.currency), [state?.currency]);
  const s = useMemo(() => statsOf(state?.cards || []), [state?.cards]);
  const capacity = useMemo(() => {
    const maxPage = (state?.cards || []).reduce((m, c) => Math.max(m, c.page || 0), 0);
    return Math.max(2, Math.ceil((maxPage + 1) / 2) * 2) * SLOTS_PER_PAGE;
  }, [state?.cards]);

  const start = async (fresh, message) => {
    setChoosing(false);
    setState(fresh);
    setSaveTarget(await saveState(fresh));
    loaded.current = true;
    setIsOpen(fresh.cards.length > 0);
    if (message) notify(message);
  };

  if (choosing) {
    return (
      <Welcome
        sampleCount={seedState().cards.length}
        onBlank={() => start(blankState(), "Your binder is ready. Tap ＋ to add a card.")}
        onSample={() => {
          const s0 = seedState();
          start(s0, `Loaded the sample collection (${s0.cards.length} cards).`);
        }}
        onImport={(fresh) => start(fresh, `Imported ${fresh.cards.length} cards.`)}
      />
    );
  }

  if (!state) {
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

  const inspected = state.cards.find((c) => c.id === inspectId) || null;
  const editing = form.id ? state.cards.find((c) => c.id === form.id) || null : null;

  const saveCard = (card) => {
    if (editing) {
      update((st) => ({ ...st, cards: st.cards.map((c) => (c.id === card.id ? card : c)) }));
      notify(`Saved ${card.name}.`);
    } else {
      update((st) => {
        const slot = nextSlot(st.cards);
        return { ...st, cards: [...st.cards, { ...card, id: nextId(st.cards), page: slot.page, slot: slot.slot }] };
      });
      notify(`Added ${card.name}.`);
      setIsOpen(true);
    }
    setForm({ open: false, id: null });
  };

  const setQty = (id, qty) =>
    update((st) => ({ ...st, cards: st.cards.map((c) => (c.id === id ? { ...c, qty: Math.max(0, qty) } : c)) }));

  const removeCard = (id) => {
    const c = state.cards.find((x) => x.id === id);
    update((st) => ({ ...st, cards: st.cards.filter((x) => x.id !== id) }));
    setInspectId(null);
    if (c) notify(`Removed ${c.name}.`);
  };

  return (
    <div className={"wrap" + (isOpen ? " open" : "")}>
      {!isOpen ? (
        <Cover
          stats={s}
          fmt={fmt}
          currency={state.currency}
          capacity={capacity}
          onOpen={() => setIsOpen(true)}
          onData={() => setDataOpen(true)}
          onAdd={() => setForm({ open: true, id: null })}
        />
      ) : (
        <Binder
          cards={state.cards}
          stats={s}
          fmt={fmt}
          tab={tab}
          setTab={setTab}
          query={query}
          setQuery={setQuery}
          onInspect={setInspectId}
          onAdd={() => setForm({ open: true, id: null })}
          onData={() => setDataOpen(true)}
          onClose={() => setIsOpen(false)}
        />
      )}

      <CardDetail
        card={form.open ? null : inspected}
        fmt={fmt}
        onClose={() => setInspectId(null)}
        onQty={setQty}
        onEdit={(id) => setForm({ open: true, id })}
        onDelete={removeCard}
      />

      <CardForm
        open={form.open}
        card={editing}
        onCancel={() => setForm({ open: false, id: null })}
        onSave={saveCard}
      />

      <DataSharing
        open={dataOpen}
        onClose={() => setDataOpen(false)}
        state={state}
        fmt={fmt}
        persisted={persisted}
        saveTarget={saveTarget}
        notify={notify}
        onSaveFile={saveFile}
        onCurrency={(currency) => update((st) => ({ ...st, currency }))}
        onReset={() => {
          setState({ ...blankState(state.currency), updatedAt: new Date().toISOString() });
          setInspectId(null);
          setQuery("");
        }}
        onRestoreSeed={() => {
          setState(seedState());
          setInspectId(null);
          setQuery("");
        }}
        onImport={(cards, currency, mode) => {
          update((st) =>
            mode === "merge"
              ? { ...st, cards: mergeCards(st.cards, cards) }
              : { ...st, origin: "import", currency: currency || st.currency, cards }
          );
          setInspectId(null);
          setQuery("");
        }}
      />

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
      {BLANK_STARTER && <span className="sr-only">Blank starter build</span>}
    </div>
  );
}
