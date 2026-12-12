import { useEffect, useRef } from "react";

/** Native <dialog> shown as a bottom sheet on phones and a centred panel on wider screens. */
export default function Modal({ open, onClose, title, children, footer, wide = false, labelledBy }) {
  const ref = useRef(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      if (typeof d.showModal === "function") d.showModal();
      else d.setAttribute("open", "");
      document.documentElement.classList.add("modal-open");
    } else if (!open && d.open) {
      d.close();
    }
    if (!open) document.documentElement.classList.remove("modal-open");
  }, [open]);

  useEffect(() => () => document.documentElement.classList.remove("modal-open"), []);

  const onCancel = (e) => {
    e.preventDefault();
    onClose?.();
  };

  const onClick = (e) => {
    // Tap on the backdrop closes the sheet.
    if (e.target === ref.current) onClose?.();
  };

  const titleId = labelledBy || (title ? "modal-title-" + String(title).replace(/\W+/g, "-").toLowerCase() : undefined);

  return (
    <dialog ref={ref} className={"sheet" + (wide ? " wide" : "")} onCancel={onCancel} onClick={onClick} aria-labelledby={titleId}>
      {open && (
        <div className="sheet-inner">
          <div className="sheet-grip" aria-hidden="true" />
          {title && (
            <header className="sheet-head">
              <h2 id={titleId}>{title}</h2>
              <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
                ✕
              </button>
            </header>
          )}
          <div className="sheet-body">{children}</div>
          {footer && <footer className="sheet-foot">{footer}</footer>}
        </div>
      )}
    </dialog>
  );
}
