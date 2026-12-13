import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { IconX } from "./icons";

/**
 * Bottom sheet used for every editor in the app.
 * Traps focus, closes on Esc / backdrop tap, and locks background scroll.
 */
export function Sheet({
  title,
  onClose,
  children,
  footer,
  headerAction,
  autoFocus = true,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  headerAction?: ReactNode;
  /** Focus the first field on open. Off for things you open to read first. */
  autoFocus?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // The latest onClose, without making the effect below depend on it: callers
  // pass a fresh function every render, and re-running the effect on each
  // keystroke stole focus back to the first field (typing in a note's body
  // jumped to its title).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const prevFocus = document.activeElement as HTMLElement | null;

    // Focus the first meaningful control, not the close button.
    const timer = setTimeout(() => {
      if (!autoFocus) return;
      const el = ref.current?.querySelector<HTMLElement>(
        "input:not([type=hidden]), textarea, select, button.btn",
      );
      el?.focus();
    }, 60);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key !== "Tab" || !ref.current) return;
      const focusables = ref.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = prevOverflow;
      clearTimeout(timer);
      prevFocus?.focus?.();
    };
  }, []);

  // Rendered on <body>, not where it was called from. Each section pane is a
  // containing block for its `fixed` children (that is what keeps the + button
  // attached while a section slides), and a sheet has to cover the whole
  // screen — header and nav bar included — not just the pane it came from.
  return createPortal(
    <div
      className="sheet-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        ref={ref}
        style={{ position: "relative" }}
      >
        <span className="sheet-grip" />
        <div className="sheet-head">
          <h2 className="sheet-title grow">{title}</h2>
          {headerAction}
          <button className="icon-btn ghost" onClick={onClose} aria-label="סגירה">
            <IconX size={20} />
          </button>
        </div>
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
