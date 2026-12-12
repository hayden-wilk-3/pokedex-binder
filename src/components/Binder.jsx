import { useEffect, useMemo, useRef, useState } from "react";
import { SLOTS_PER_PAGE, TABS, TYPE_COLORS, TYPE_ICON, layoutPockets } from "../lib/collection.js";
import { useImage } from "../lib/images.js";

function useWideSpread() {
  const query = "(min-width: 760px), (orientation: landscape) and (min-width: 560px)";
  const get = () => typeof window !== "undefined" && window.matchMedia(query).matches;
  const [wide, setWide] = useState(get);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setWide(mq.matches);
    mq.addEventListener ? mq.addEventListener("change", on) : mq.addListener(on);
    return () => (mq.removeEventListener ? mq.removeEventListener("change", on) : mq.removeListener(on));
  }, []);
  return wide;
}

function Pocket({ card, fmt, onInspect, hideValues }) {
  const resolve = useImage();
  if (!card) return <div className="slot empty" aria-label="Empty pocket" />;
  const color = TYPE_COLORS[card.type] || TYPE_COLORS.Colorless;
  const img = resolve(card.image);
  return (
    <div className={"slot" + (card.qty === 0 ? " missing" : "")}>
      {!hideValues && <span className="price">{fmt(card.value)}</span>}
      {card.qty > 1 && <span className="qty-badge">×{card.qty}</span>}
      <button
        type="button"
        className="card"
        style={{ background: `linear-gradient(160deg, ${color}, rgba(255,255,255,.55))` }}
        onClick={() => onInspect(card.id)}
        aria-label={`Inspect ${card.name}, ${card.set} ${card.number}`}
      >
        {img ? (
          <img className="pic" src={img} alt="" loading="lazy" decoding="async" draggable="false" />
        ) : (
          <>
            <b className="card-name">{card.name}</b>
            <span className="art" aria-hidden="true">
              {TYPE_ICON[card.type] || "⭐"}
            </span>
            <span className="card-meta">
              {card.set} {card.number}
              <br />
              {card.rarity && <span className="tag">{card.rarity}</span>}
              {card.condition && <span className="tag">{card.condition}</span>}
            </span>
          </>
        )}
      </button>
    </div>
  );
}

export default function Binder({
  cards, stats, fmt, tab, setTab, query, setQuery, onInspect, onAdd, onData, onClose, readOnly = false, banner = null,
  hideValues = false, closeLabel = "Close", onShare,
}) {
  const wide = useWideSpread();
  const perView = wide ? 2 : 1;
  const [start, setStart] = useState(1);
  const [turn, setTurn] = useState("");
  const [searchOpen, setSearchOpen] = useState(Boolean(query));
  const touch = useRef(null);
  const searchRef = useRef(null);

  const pockets = useMemo(() => layoutPockets(cards, tab, query), [cards, tab, query]);
  const placed = tab === "all" && !query;

  const totalPages = useMemo(() => {
    const used = Math.ceil(pockets.length / SLOTS_PER_PAGE);
    let n = placed ? Math.max(2, used + 1) : Math.max(1, used);
    if (n % perView) n += perView - (n % perView);
    return n;
  }, [pockets.length, placed, perView]);

  useEffect(() => setStart(1), [tab, query]);
  useEffect(() => {
    setStart((s) => {
      let v = Math.min(s, totalPages - perView + 1);
      if (perView === 2 && v % 2 === 0) v -= 1;
      return Math.max(1, v);
    });
  }, [perView, totalPages]);
  useEffect(() => {
    if (searchOpen) searchRef.current?.focus();
  }, [searchOpen]);

  const canPrev = start > 1;
  const canNext = start + perView <= totalPages;

  const flip = (dir) => {
    if ((dir < 0 && !canPrev) || (dir > 0 && !canNext)) return;
    setTurn("");
    requestAnimationFrame(() => {
      setStart((s) => s + dir * perView);
      setTurn(dir > 0 ? "turn-next" : "turn-prev");
    });
  };

  useEffect(() => {
    const onKey = (e) => {
      if (document.querySelector("dialog[open]")) return;
      if (e.target && /input|textarea|select/i.test(e.target.tagName)) return;
      if (e.key === "ArrowRight") flip(1);
      if (e.key === "ArrowLeft") flip(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const onTouchStart = (e) => {
    const t = e.touches[0];
    touch.current = { x: t.clientX, y: t.clientY, t: Date.now() };
  };
  const onTouchEnd = (e) => {
    const s = touch.current;
    touch.current = null;
    if (!s) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - s.x;
    const dy = t.clientY - s.y;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4 && Date.now() - s.t < 800) flip(dx < 0 ? 1 : -1);
  };

  const pages = [];
  for (let p = start; p < start + perView; p++) pages.push(p);

  const label = perView === 2 ? `Pages ${start}–${start + 1} of ${totalPages}` : `Page ${start} of ${totalPages}`;
  const shown = pockets.filter(Boolean).length;

  return (
    <section className="book" aria-label="Binder pages">
      <div className="top">
        <div className="spine">
          <span>{stats.count} cards</span>
          {!hideValues && (
            <>
              <span className="dot" aria-hidden="true">·</span>
              <span>{fmt(stats.total)}</span>
            </>
          )}
        </div>
        <div className="top-actions">
          <button
            type="button"
            className={"icon-btn" + (searchOpen ? " on" : "")}
            onClick={() => {
              if (searchOpen) setQuery("");
              setSearchOpen(!searchOpen);
            }}
            aria-label={searchOpen ? "Close search" : "Search cards"}
            aria-expanded={searchOpen}
          >
            🔍
          </button>
          {!readOnly && (
            <>
              <button type="button" className="icon-btn" onClick={onAdd} aria-label="Add card">
                ＋
              </button>
              {onShare && (
                <button type="button" className="icon-btn" onClick={onShare} aria-label="Share binder">
                  ⇪
                </button>
              )}
              <button type="button" className="icon-btn" onClick={onData} aria-label="Account, data and sharing">
                ⚙︎
              </button>
            </>
          )}
          <button type="button" className="ghost" onClick={onClose}>
            {closeLabel}
          </button>
        </div>
      </div>

      {banner}

      {searchOpen && (
        <div className="search">
          <input
            ref={searchRef}
            type="search"
            inputMode="search"
            enterKeyHint="search"
            placeholder="Find a Pokémon, set, rarity…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Find cards"
          />
          {query && (
            <span className="search-count" role="status">
              {shown} match{shown === 1 ? "" : "es"}
            </span>
          )}
        </div>
      )}

      <div className="layout">
        <div className="tabs" role="tablist" aria-label="Sort binder">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div
          className={"spread " + (perView === 2 ? "two " : "one ") + turn}
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
          onAnimationEnd={() => setTurn("")}
        >
          {perView === 2 && (
            <div className="rings" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </div>
          )}
          {pages.map((page) => (
            <div className="pg" key={page}>
              <h3>Page {page}</h3>
              <div className="grid">
                {Array.from({ length: SLOTS_PER_PAGE }, (_, s) => {
                  const card = pockets[(page - 1) * SLOTS_PER_PAGE + s];
                  return <Pocket key={s} card={card} fmt={fmt} onInspect={onInspect} hideValues={hideValues} />;
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      <nav className="nav" aria-label="Turn pages">
        <button type="button" onClick={() => flip(-1)} disabled={!canPrev} aria-label="Previous page">
          ‹ Prev
        </button>
        <span aria-live="polite">{label}</span>
        <button type="button" onClick={() => flip(1)} disabled={!canNext} aria-label="Next page">
          Next ›
        </button>
      </nav>

      {cards.length === 0 && !readOnly && (
        <p className="msg">
          Every pocket is empty. Tap <b>＋</b> to add your first card, or import a binder from <b>⚙︎</b>.
        </p>
      )}
      {cards.length > 0 && query && shown === 0 && <p className="msg">No cards match “{query}”.</p>}
      {cards.length > 0 && !query && <p className="msg hint">Swipe or use the arrows to turn pages. Tap a card to inspect it.</p>}
    </section>
  );
}
