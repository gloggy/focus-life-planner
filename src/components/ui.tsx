import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { IconCheck, IconChevronDown, IconX } from "./icons";

// ---- toast -----------------------------------------------------------------
interface ToastCtx {
  show: (message: string, emoji?: string) => void;
}

const ToastContext = createContext<ToastCtx>({ show: () => {} });

export function useToast() {
  return useContext(ToastContext);
}

export function ToastHost({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ id: number; msg: string; emoji?: string } | null>(
    null,
  );
  const timer = useRef<ReturnType<typeof setTimeout>>();

  const show = useCallback((msg: string, emoji?: string) => {
    setToast({ id: Date.now(), msg, emoji });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), 2600);
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  const value = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast && (
        <div className="toast-wrap">
          <div className="toast" role="status" key={toast.id}>
            {toast.emoji && <span>{toast.emoji}</span>}
            <span>{toast.msg}</span>
          </div>
        </div>
      )}
    </ToastContext.Provider>
  );
}

// ---- progress ring ---------------------------------------------------------
export function Ring({
  progress,
  size = 64,
  stroke = 7,
  children,
}: {
  progress: number; // 0..1
  size?: number;
  stroke?: number;
  children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, progress));
  return (
    <div className="ring-wrap" style={{ width: size, height: size }}>
      <svg className="ring" width={size} height={size}>
        <circle className="track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} />
        <circle
          className="value"
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={stroke}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - p)}
        />
      </svg>
      {children && <div className="ring-label">{children}</div>}
    </div>
  );
}

export function Bar({ progress }: { progress: number }) {
  return (
    <div className="bar">
      <span style={{ width: `${Math.max(0, Math.min(1, progress)) * 100}%` }} />
    </div>
  );
}

// ---- small building blocks -------------------------------------------------
export function Stat({
  value,
  label,
  tone,
}: {
  value: ReactNode;
  label: string;
  tone?: "pos" | "neg";
}) {
  return (
    <div className="stat">
      <div className={`stat-value ${tone || ""}`}>{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
}

export function Empty({
  emoji,
  title,
  text,
  action,
}: {
  emoji: string;
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty-emoji">{emoji}</div>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

export function SectionTitle({
  title,
  count,
  action,
}: {
  title: string;
  count?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="section-title">
      <div className="row" style={{ gap: 8 }}>
        <h2>{title}</h2>
        {count != null && <span className="count">{count}</span>}
      </div>
      {action}
    </div>
  );
}

export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <div className="field">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="tiny faint">{hint}</span>}
    </div>
  );
}

/** A closable bar that hides the fields most edits never touch. */
export function Collapsible({
  label,
  badge,
  defaultOpen,
  open: openProp,
  onToggle,
  action,
  children,
}: {
  label: string;
  badge?: number;
  defaultOpen?: boolean;
  /** Controlled mode: pass both to keep the open state somewhere that lives
      longer than this component (a screen that unmounts, for instance). */
  open?: boolean;
  onToggle?: (open: boolean) => void;
  /** A control that belongs to the bar itself, not to what it hides. */
  action?: ReactNode;
  children: ReactNode;
}) {
  const [openState, setOpen] = useState(!!defaultOpen);
  const open = openProp ?? openState;
  const toggle = () => {
    if (onToggle) onToggle(!open);
    else setOpen((v) => !v);
  };
  return (
    <div className="collapsible">
      <button className="collapsible-head" onClick={toggle} aria-expanded={open}>
        <span className={`chev ${open ? "open" : ""}`}>
          <IconChevronDown size={15} />
        </span>
        <span className="grow">{label}</span>
        {badge ? <span className="count">{badge}</span> : null}
        {action}
      </button>
      {open && <div className="collapsible-body">{children}</div>}
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (v: T) => void;
}) {
  return (
    <div className="segmented" role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={o.value === value}
          className={o.value === value ? "on" : ""}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * A tab strip with its panel below. Tabs are tapped, never swiped: a
 * horizontal swipe anywhere in the app moves between the five main sections,
 * and having two things react to the same gesture made both feel unreliable.
 */
export function SwipeTabs<T extends string>({
  value,
  options,
  onChange,
  children,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (v: T) => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  /**
   * Switching tab starts the new list at its top. Without this you land
   * wherever the previous list happened to be scrolled to — halfway down a
   * list you have never seen.
   */
  const pick = (v: T) => {
    if (v !== value) ref.current?.closest(".pane-scroll")?.scrollTo({ top: 0 });
    onChange(v);
  };

  return (
    <>
      {/* Sticky: on a long list the tabs are the way back out, and hunting for
          them at the top of a 3-screen scroll is the opposite of that. */}
      <div className="tabs-sticky" ref={ref}>
        <Segmented value={value} options={options} onChange={pick} />
      </div>
      <div className="stack">{children}</div>
    </>
  );
}

/**
 * A draggable step bar: drag (or tap) anywhere on it to set the count.
 * Renders one notch per step so progress is readable at a glance.
 * RTL-aware — it fills from the right.
 */
export function StepBar({
  value,
  max,
  color,
  onChange,
  compact,
  label,
}: {
  value: number;
  max: number;
  color: string;
  onChange: (v: number) => void;
  compact?: boolean;
  label?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const valueFromPointer = (clientX: number) => {
    const el = ref.current;
    if (!el) return value;
    const r = el.getBoundingClientRect();
    // RTL: the start of the bar is its right edge.
    const ratio = (r.right - clientX) / r.width;
    return Math.max(0, Math.min(max, Math.ceil(ratio * max)));
  };

  const apply = (clientX: number) => {
    const next = valueFromPointer(clientX);
    if (next !== value) onChange(next);
  };

  // Many small notches read as noise on a phone — past 6 steps show one
  // continuous bar with a fill instead.
  const solid = max > 6;

  return (
    <div
      ref={ref}
      className={`step-bar ${compact ? "compact" : ""} ${solid ? "solid" : ""}`}
      style={{ ["--area" as string]: color }}
      role="slider"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      tabIndex={0}
      onPointerDown={(e) => {
        e.stopPropagation();
        dragging.current = true;
        (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
        apply(e.clientX);
      }}
      onPointerMove={(e) => {
        if (!dragging.current) return;
        e.preventDefault();
        apply(e.clientX);
      }}
      onPointerUp={() => {
        dragging.current = false;
      }}
      onPointerCancel={() => {
        dragging.current = false;
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft" || e.key === "ArrowUp")
          onChange(Math.min(max, value + 1));
        if (e.key === "ArrowRight" || e.key === "ArrowDown")
          onChange(Math.max(0, value - 1));
      }}
    >
      {solid ? (
        <span className="step-fill" style={{ width: `${(value / max) * 100}%` }} />
      ) : (
        Array.from({ length: max }, (_, i) => (
          <span key={i} className={`step-notch ${i < value ? "on" : ""}`} />
        ))
      )}
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  /** A line under the label, for what the switch actually does. */
  hint?: string;
}) {
  return (
    <button
      className="row between"
      style={{ width: "100%", background: "none", border: 0, padding: 0, color: "inherit" }}
      onClick={() => onChange(!checked)}
      aria-pressed={checked}
    >
      <span className="grow" style={{ textAlign: "start", minWidth: 0 }}>
        <span style={{ fontWeight: 600, fontSize: 15 }}>{label}</span>
        {hint && (
          <span className="tiny faint" style={{ display: "block" }}>
            {hint}
          </span>
        )}
      </span>
      <span className={`switch ${checked ? "on" : ""}`} />
    </button>
  );
}

export function ColorPicker({
  value,
  onChange,
  colors,
}: {
  value: string;
  onChange: (c: string) => void;
  colors: string[];
}) {
  return (
    <div className="row wrap" style={{ gap: 8 }}>
      {colors.map((c) => (
        <button
          key={c}
          className={`swatch ${c === value ? "on" : ""}`}
          style={{ background: c }}
          onClick={() => onChange(c)}
          aria-label={`צבע ${c}`}
        />
      ))}
    </div>
  );
}

export function EmojiPicker({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (e: string) => void;
  options: string[];
}) {
  return (
    <div className="scroll-x">
      {options.map((e) => (
        <button
          key={e}
          className={`emoji-btn ${e === value ? "on" : ""}`}
          onClick={() => onChange(e)}
          aria-label={e}
          style={{ flex: "none" }}
        >
          {e}
        </button>
      ))}
    </div>
  );
}

/** Checkbox styled as the app's tick square. */
export function Check({
  on,
  onClick,
  round,
  label,
}: {
  on: boolean;
  onClick: () => void;
  round?: boolean;
  label: string;
}) {
  return (
    <button
      className={`check ${on ? "on" : ""} ${round ? "round" : ""}`}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-pressed={on}
      aria-label={label}
    >
      <IconCheck size={16} />
    </button>
  );
}

/** Simple confirm inline row used by destructive actions. */
export function ConfirmButton({
  label,
  confirmLabel = "בטוח?",
  onConfirm,
  className = "btn danger sm",
}: {
  label: string;
  confirmLabel?: string;
  onConfirm: () => void;
  className?: string;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3500);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button
      className={className}
      onClick={() => {
        if (armed) {
          onConfirm();
          setArmed(false);
        } else setArmed(true);
      }}
    >
      {armed ? confirmLabel : label}
    </button>
  );
}

// ---- number stepper --------------------------------------------------------
export function Stepper({
  value,
  onChange,
  min = 0,
  max = 999,
  step = 1,
  suffix,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
}) {
  const clamp = (v: number) => Math.max(min, Math.min(max, v));
  return (
    <div className="row" style={{ gap: 10 }}>
      <button className="icon-btn" onClick={() => onChange(clamp(value - step))} aria-label="הפחת">
        −
      </button>
      <div className="grow center tabular" style={{ fontSize: 18, fontWeight: 800 }}>
        {value}
        {suffix ? ` ${suffix}` : ""}
      </div>
      <button className="icon-btn" onClick={() => onChange(clamp(value + step))} aria-label="הוסף">
        +
      </button>
    </div>
  );
}

export { IconX };
