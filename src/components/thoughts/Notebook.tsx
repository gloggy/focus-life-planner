import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type React from "react";
import "@fontsource/playpen-sans-hebrew/hebrew-400.css";
import "@fontsource/playpen-sans-hebrew/hebrew-700.css";
import "@fontsource/playpen-sans-hebrew/latin-400.css";
import "@fontsource/amatic-sc/hebrew-700.css";
import "@fontsource/amatic-sc/latin-700.css";
import { actions, useData } from "../../lib/store";
import { useSticky } from "../../lib/sticky";
import type { JournalEntry, Mood } from "../../lib/types";
import { MOODS, moodMeta } from "../../lib/prompts";
import { hebrewDateLabel, hebrewYearLabel } from "../../lib/hebcal";
import { HE_MONTHS, dayName, fromISO, todayISO } from "../../lib/util";
import { IconChevronLeft, IconChevronRight } from "../icons";

/** One page of the notebook: a date, and what was written freely on it. */
interface Leaf {
  date: string;
  note: string;
  mood?: Mood;
}

interface Flip {
  /** 1 = forward (the current page lifts away), -1 = back (the previous returns). */
  dir: 1 | -1;
  target: number;
  /** "drag": the finger holds it. "anim": it is swinging on its own. */
  phase: "drag" | "anim";
  /** Whether the turn goes through, or falls back. */
  commit: boolean;
  /** Released from a drag — already at the finger's angle, do not reset it. */
  fromDrag?: boolean;
}

const TURN_MS = 420;

/**
 * היומן — a notebook of free writing.
 *
 * The cover, an index, then one page per day you wrote on. Tap a page and
 * write on it, on the lines. Pages turn in 3-D around the spine — dragged with
 * the finger, or flipped straight to today, the index, any date, or anywhere
 * along the slider.
 *
 * Performance note: during a drag nothing re-renders. The page's transform is
 * written straight to the DOM once per animation frame; React state changes
 * only when a turn starts and when it ends. (The first version re-rendered the
 * whole book — both pages and the cover's drawing — on every finger move.)
 */
export function Notebook(_: {
  onOpenDay: (date: string) => void;
  onOpenEntry: (e: JournalEntry) => void;
}) {
  const data = useData();
  const today = todayISO();
  const book = useRef<HTMLDivElement>(null);
  const turnEl = useRef<HTMLDivElement>(null);
  const foldEl = useRef<HTMLDivElement>(null);
  const castEl = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useSticky<number>("notebook.page", 0);
  const [flip, setFlip] = useState<Flip | null>(null);
  const [extra, setExtra] = useState<string | null>(null);
  const [scrub, setScrub] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [height, setHeight] = useState<number | undefined>(undefined);
  const drag = useRef<{
    x: number;
    y: number;
    t: number;
    id: number;
    horizontal?: boolean;
    dir?: 1 | -1;
  } | null>(null);
  const angle = useRef(0);
  const raf = useRef(0);

  /** Days with free writing, oldest first — plus today, plus a date jumped to. */
  const leaves = useMemo(() => {
    const map = new Map<string, Leaf>();
    for (const p of data.days) {
      if (p.note?.trim() && p.date <= today) {
        map.set(p.date, { date: p.date, note: p.note, mood: p.mood });
      }
    }
    for (const d of [today, extra]) {
      if (d && !map.has(d)) {
        const p = data.days.find((x) => x.date === d);
        map.set(d, { date: d, note: p?.note ?? "", mood: p?.mood });
      }
    }
    return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
  }, [data.days, today, extra]);

  const total = leaves.length + 2; // 0 = cover, 1 = index, then the days
  const current = Math.min(index, total - 1);
  const todayPage = leaves.findIndex((l) => l.date === today) + 2;

  const labelFor = (i: number) => {
    if (i <= 0) return "כריכה";
    if (i === 1) return "מפתח";
    const l = leaves[i - 2];
    if (!l) return "";
    const d = fromISO(l.date);
    return l.date === today
      ? "היום"
      : `${d.getDate()}.${d.getMonth() + 1}.${String(d.getFullYear()).slice(2)}`;
  };

  // ---- the book reaches down to the bottom bar ----------------------------
  useLayoutEffect(() => {
    const fit = () => {
      const el = book.current;
      if (!el) return;
      const pane = el.closest(".pane-scroll") as HTMLElement | null;
      // Where the book starts when the screen is scrolled to the top.
      const topAtRest = el.getBoundingClientRect().top + (pane?.scrollTop ?? 0);
      const nav = document.querySelector(".bottom-nav");
      const bottom = nav ? nav.getBoundingClientRect().top : window.innerHeight;
      setHeight(Math.max(360, Math.round(bottom - topAtRest - 12)));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  // ---- painting a turn -----------------------------------------------------
  const paint = (a: number) => {
    const lift = Math.sin((a * Math.PI) / 180);
    if (turnEl.current) turnEl.current.style.transform = `rotateY(${a}deg)`;
    if (foldEl.current) foldEl.current.style.opacity = String(0.5 * lift);
    if (castEl.current) castEl.current.style.opacity = String(0.42 * lift);
  };

  /** Turn to any page, as one swing — forward or back. */
  const turnTo = useCallback(
    (target: number) => {
      const t = Math.max(0, Math.min(total - 1, target));
      if (t === current || flip) return;
      setFlip({ dir: t > current ? 1 : -1, target: t, phase: "anim", commit: true });
    },
    [total, current, flip],
  );

  // Start the swing once the turning page is in the DOM.
  useLayoutEffect(() => {
    const el = turnEl.current;
    if (!flip || !el) return;
    const start = flip.dir === 1 ? 0 : 180;
    const end = flip.dir === 1 ? 180 : 0;
    const bookEl = book.current;
    if (flip.phase === "drag") {
      el.classList.remove("animating");
      bookEl?.classList.remove("animating");
      paint(start);
      angle.current = start;
      return;
    }
    if (!flip.fromDrag) {
      el.classList.remove("animating");
      paint(start);
      void el.getBoundingClientRect(); // commit the start before animating
    }
    el.classList.add("animating");
    bookEl?.classList.add("animating");
    paint(flip.commit ? end : start);
    const t = window.setTimeout(finish, TURN_MS + 120); // if transitionend never comes
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flip?.phase, flip?.target, flip?.dir, flip?.commit]);

  const finish = () => {
    setFlip((f) => {
      if (!f || f.phase !== "anim") return f;
      if (f.commit) setIndex(f.target);
      return null;
    });
  };

  // ---- the finger ------------------------------------------------------------
  // A Hebrew book: the spine is on the right, and the next page is turned by
  // carrying its free (left) edge over to the right. Drag right = forward.
  const onPointerDown = (e: React.PointerEvent) => {
    // A turn still swinging finishes at once, so flipping fast never stalls.
    if (flip) {
      if (flip.phase !== "anim") return;
      if (flip.commit) setIndex(flip.target);
      setFlip(null);
    }
    // With a mouse, dragging inside the text being edited selects text. On a
    // touch screen a sideways swipe there is a page turn.
    const t = e.target as HTMLElement;
    if (e.pointerType === "mouse" && t.tagName === "TEXTAREA" && document.activeElement === t) {
      return;
    }
    drag.current = { x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId };
  };

  /** The browser took the gesture over: put the page back where it was. */
  const onPointerCancel = () => {
    const d = drag.current;
    drag.current = null;
    cancelAnimationFrame(raf.current);
    raf.current = 0;
    if (d?.horizontal) {
      setFlip((f) => (f ? { ...f, phase: "anim", commit: false, fromDrag: true } : f));
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (d.horizontal === undefined) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      d.horizontal = Math.abs(dx) > Math.abs(dy) * 1.2;
      if (!d.horizontal) return; // a vertical scroll inside the page
      const dir: 1 | -1 = dx > 0 ? 1 : -1;
      if ((dir === 1 && current >= total - 1) || (dir === -1 && current <= 0)) {
        drag.current = null;
        return;
      }
      d.dir = dir;
      book.current?.classList.add("dragging");
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        /* capture is a nicety — the drag works without it */
      }
      (document.activeElement as HTMLElement | null)?.blur?.();
      setFlip({ dir, target: current + dir, phase: "drag", commit: false });
      return;
    }
    if (!d.horizontal || !d.dir) return;
    const w = book.current?.clientWidth || 320;
    const p = Math.max(0, Math.min(1, (d.dir === 1 ? dx : -dx) / (w * 0.85)));
    angle.current = d.dir === 1 ? p * 180 : 180 - p * 180;
    if (!raf.current) {
      raf.current = requestAnimationFrame(() => {
        raf.current = 0;
        paint(angle.current);
      });
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    book.current?.classList.remove("dragging");
    if (d.horizontal && d.dir) {
      cancelAnimationFrame(raf.current);
      raf.current = 0;
      paint(angle.current);
      const dx = e.clientX - d.x;
      const speed = Math.abs(dx) / Math.max(1, e.timeStamp - d.t); // px per ms
      const progress = d.dir === 1 ? angle.current / 180 : (180 - angle.current) / 180;
      const commit = progress > 0.3 || speed > 0.4;
      setFlip((f) => (f ? { ...f, phase: "anim", commit, fromDrag: true } : f));
      return;
    }
    // A plain tap on the cover opens the notebook. Anywhere else, a tap is
    // for writing — the page is the text box.
    if (current === 0) turnTo(1);
  };

  // Keyboard on a desktop: ← is forward in a right-to-left book.
  const keyTurn = useRef(turnTo);
  keyTurn.current = turnTo;
  const cur = useRef(current);
  cur.current = current;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.("input, textarea")) return;
      if (e.key === "ArrowLeft") keyTurn.current(cur.current + 1);
      if (e.key === "ArrowRight") keyTurn.current(cur.current - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // The slider jumps once it stops moving — thumbing the book's edge.
  useEffect(() => {
    if (scrub === null) return;
    const t = window.setTimeout(() => {
      turnTo(scrub);
      setScrub(null);
    }, 320);
    return () => window.clearTimeout(t);
  }, [scrub, turnTo]);

  /** Any date: its page, or a fresh page for it to write on. */
  const jumpToDate = (iso: string) => {
    if (!iso || iso > today) return;
    setExtra(iso);
  };
  // Once the extra page exists, go to it.
  useEffect(() => {
    if (!extra) return;
    const i = leaves.findIndex((l) => l.date === extra);
    if (i >= 0) turnTo(i + 2);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [extra]);

  const onJumpIndex = useCallback(
    (date: string) => turnTo(leaves.findIndex((l) => l.date === date) + 2),
    [leaves, turnTo],
  );

  const renderPage = (i: number) => {
    if (i <= 0) return <Cover today={today} />;
    if (i === 1)
      return <IndexPage leaves={leaves} query={query} onQuery={setQuery} onJump={onJumpIndex} />;
    const l = leaves[i - 2];
    return l ? <PaperPage leaf={l} number={i - 1} isToday={l.date === today} /> : null;
  };

  const base = flip ? (flip.dir === 1 ? flip.target : current) : current;
  const turning = flip ? (flip.dir === 1 ? current : flip.target) : null;
  const shown = flip?.commit ? flip.target : current;
  const remaining = total - 1 - (flip ? Math.max(current, flip.target) : current);

  return (
    <div className="stack nb-wrap">
      <div className="nb-toolbar">
        <button
          className="icon-btn ghost"
          onClick={() => turnTo(current - 1)}
          disabled={current === 0}
          aria-label="הדף הקודם"
        >
          <IconChevronRight size={20} />
        </button>
        <span className="nb-toolbar-label">
          {labelFor(shown)}
          {shown > 1 && (
            <span className="tiny faint">
              {" "}
              · דף {shown - 1} מתוך {leaves.length}
            </span>
          )}
        </span>
        <button
          className="icon-btn ghost"
          onClick={() => turnTo(current + 1)}
          disabled={current >= total - 1}
          aria-label="הדף הבא"
        >
          <IconChevronLeft size={20} />
        </button>
      </div>

      <div className="nb-jumps">
        <button className="chip sm" onClick={() => turnTo(todayPage)} disabled={current === todayPage}>
          ✨ היום
        </button>
        <button className="chip sm" onClick={() => turnTo(1)} disabled={current === 1}>
          📑 מפתח
        </button>
        <label className="chip sm nb-date-jump">
          📅 לתאריך…
          <input
            type="date"
            max={today}
            onChange={(e) => jumpToDate(e.target.value)}
            aria-label="מעבר לתאריך"
          />
        </label>
        <input
          className="nb-scrub-input"
          type="range"
          min={0}
          max={total - 1}
          value={scrub ?? current}
          onChange={(e) => setScrub(Number(e.target.value))}
          aria-label="דפדוף מהיר"
        />
      </div>

      {/* The stage clips sideways only: a page lifting toward you must not
          widen the screen, but its shadow may fall below the book. */}
      <div className="nb-stage">
        <div
          className="nb-book"
          ref={book}
          style={height ? { height } : undefined}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
        >
          {remaining > 0 && (
            <div
              className="nb-edges"
              style={{ ["--n" as string]: Math.min(6, Math.ceil(remaining / 3)) }}
              aria-hidden="true"
            />
          )}

          <div className="nb-leaf base" key={`b-${base}`}>
            {renderPage(base)}
            {flip && <div className="nb-cast" ref={castEl} style={{ opacity: 0 }} />}
          </div>

          {turning !== null && (
            <div
              className="nb-leaf turning"
              key={`t-${turning}`}
              ref={turnEl}
              onTransitionEnd={(e) => {
                if (e.target === e.currentTarget) finish();
              }}
            >
              <div className="nb-face front">
                {renderPage(turning)}
                <div className="nb-fold" ref={foldEl} style={{ opacity: 0 }} />
              </div>
              <div className="nb-face back" aria-hidden="true">
                <div className="nb-page nb-paper nb-backside" />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
/** The cover: blush card stock, a floral wreath, spiral binding, an elastic. */
const Cover = memo(function Cover({ today }: { today: string }) {
  return (
    <div className="nb-page nb-cover" aria-label="היומן — הקשה פותחת">
      <div className="nb-spiral" aria-hidden="true">
        {Array.from({ length: 16 }, (_, i) => (
          <i key={i} />
        ))}
      </div>
      <div className="nb-cover-frame">
        <Sprig className="nb-sprig tl" />
        <Sprig className="nb-sprig br" />
        <div className="nb-wreath">
          <Wreath />
          <div className="nb-cover-title">
            <span>היומן</span>
            <span>שלי</span>
          </div>
        </div>
        <div className="nb-cover-year">{hebrewYearLabel(today)}</div>
        <div className="nb-cover-sub">{fromISO(today).getFullYear()}</div>
      </div>
      <div className="nb-elastic" aria-hidden="true" />
      <div className="nb-ribbon" aria-hidden="true" />
    </div>
  );
});

/** A ring of leaves and small flowers — drawn, so it needs no image. */
function Wreath() {
  const R = 78;
  const items = Array.from({ length: 30 }, (_, i) => {
    const a = (i / 30) * Math.PI * 2 - Math.PI / 2;
    return { a, x: 100 + R * Math.cos(a), y: 100 + R * Math.sin(a), i };
  });
  const greens = ["#7fa37a", "#9bbf8a", "#6d8f6a", "#b5c9a3"];
  const pinks = ["#f2a7a9", "#f7c3b8", "#e8898f", "#f9d7cd"];
  return (
    <svg viewBox="0 0 200 200" className="nb-wreath-svg" aria-hidden="true">
      <circle cx="100" cy="100" r="62" fill="#fdf4ee" />
      <circle cx="100" cy="100" r="62" fill="none" stroke="#e7c9bb" strokeWidth="1.2" />
      {items.map(({ a, x, y, i }) => {
        const deg = (a * 180) / Math.PI;
        const flip = i % 2 ? 1 : -1;
        return (
          <g key={i}>
            <ellipse
              cx={x + flip * 5 * Math.cos(a + Math.PI / 2)}
              cy={y + flip * 5 * Math.sin(a + Math.PI / 2)}
              rx="9"
              ry="3.6"
              fill={greens[i % greens.length]}
              transform={`rotate(${deg + 90 + flip * 35} ${x} ${y})`}
              opacity="0.9"
            />
            {i % 5 === 0 && <Bloom x={x} y={y} r={8} color={pinks[(i / 5) % pinks.length]} />}
            {i % 5 === 2 && <circle cx={x} cy={y} r="2.4" fill="#f4b6a6" />}
          </g>
        );
      })}
      {/* a heavier cluster at the top and the bottom, like pressed flowers */}
      <Bloom x={78} y={30} r={11} color="#f2a7a9" />
      <Bloom x={96} y={24} r={8} color="#f9d7cd" />
      <Bloom x={122} y={172} r={11} color="#e8898f" />
      <Bloom x={104} y={178} r={7} color="#f7c3b8" />
    </svg>
  );
}

function Bloom({ x, y, r, color }: { x: number; y: number; r: number; color: string }) {
  return (
    <g>
      {Array.from({ length: 5 }, (_, k) => {
        const a = (k / 5) * Math.PI * 2;
        return (
          <circle
            key={k}
            cx={x + (r * 0.55) * Math.cos(a)}
            cy={y + (r * 0.55) * Math.sin(a)}
            r={r * 0.5}
            fill={color}
          />
        );
      })}
      <circle cx={x} cy={y} r={r * 0.28} fill="#f3d27a" />
    </g>
  );
}

/** A small spray of leaves and buds for the cover's corners. */
function Sprig({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 90 90" className={className} aria-hidden="true">
      <path d="M8 82 C 30 60, 50 40, 82 10" stroke="#8aa87e" strokeWidth="1.6" fill="none" />
      {[0.15, 0.3, 0.45, 0.6, 0.75].map((t, i) => {
        const x = 8 + 74 * t;
        const y = 82 - 72 * t;
        return (
          <g key={i}>
            <ellipse cx={x - 6} cy={y - 2} rx="7" ry="3" fill="#9bbf8a" transform={`rotate(-60 ${x} ${y})`} />
            <ellipse cx={x + 4} cy={y + 5} rx="7" ry="3" fill="#7fa37a" transform={`rotate(20 ${x} ${y})`} />
          </g>
        );
      })}
      <Bloom x={80} y={12} r={9} color="#f2a7a9" />
      <Bloom x={62} y={24} r={6} color="#f9d7cd" />
    </svg>
  );
}


// ---------------------------------------------------------------------------
/** מפתח — the index: months, a dot per day written, and a search. */
const IndexPage = memo(function IndexPage({
  leaves,
  query,
  onQuery,
  onJump,
}: {
  leaves: Leaf[];
  query: string;
  onQuery: (q: string) => void;
  onJump: (date: string) => void;
}) {
  const written = leaves.filter((l) => l.note.trim());
  const months = useMemo(() => {
    const out = new Map<string, Leaf[]>();
    for (const l of written) {
      const k = l.date.slice(0, 7);
      out.set(k, [...(out.get(k) || []), l]);
    }
    return [...out.entries()].reverse();
  }, [written]);

  const q = query.trim().toLowerCase();
  const hits = q ? written.filter((l) => l.note.toLowerCase().includes(q)).reverse() : [];

  return (
    <div className="nb-page nb-paper">
      <div className="nb-paper-inner">
        <div className="nb-head">
          <span className="nb-title">מפתח</span>
          <span className="nb-date">{written.length} דפים כתובים</span>
        </div>

        <input
          className="nb-search"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          placeholder="לחפש ביומן…"
          aria-label="חיפוש ביומן"
        />

        <div className="nb-index-list">
          {q ? (
            hits.length ? (
              hits.map((l) => (
                <button className="nb-index-line" key={l.date} onClick={() => onJump(l.date)}>
                  <span>
                    {fromISO(l.date).getDate()}.{fromISO(l.date).getMonth() + 1}
                  </span>
                  <span className="grow nb-index-snip">{l.note}</span>
                </button>
              ))
            ) : (
              <p className="nb-ink-faint">לא נמצא.</p>
            )
          ) : months.length ? (
            months.map(([key, list]) => {
              const [y, m] = key.split("-").map(Number);
              return (
                <button className="nb-index-line" key={key} onClick={() => onJump(list[0].date)}>
                  <span className="nb-index-month">
                    {HE_MONTHS[m - 1]} {y}
                  </span>
                  <span className="nb-index-dots">
                    {list.map((l) => (
                      <i key={l.date} style={{ background: moodMeta(l.mood)?.color || "#b9b2a0" }} />
                    ))}
                  </span>
                  <span className="nb-ink-faint">{list.length}</span>
                </button>
              );
            })
          ) : (
            <p className="nb-ink-faint">
              עוד אין דפים כתובים.{"\n"}הדף של היום מחכה — מדפדפים אליו וכותבים.
            </p>
          )}
        </div>

        <div className="nb-legend">
          {MOODS.map((m) => (
            <span key={m.value}>
              <i style={{ background: m.color }} /> {m.label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
});

// ---------------------------------------------------------------------------
/** One day, on ruled paper — and the paper itself is where you write. */
const PaperPage = memo(function PaperPage({
  leaf,
  number,
  isToday,
}: {
  leaf: Leaf;
  number: number;
  isToday: boolean;
}) {
  const d = fromISO(leaf.date);
  return (
    <div className={`nb-page nb-paper ${isToday ? "today" : ""}`}>
      <div className="nb-paper-inner">
        <div className="nb-head">
          <div style={{ minWidth: 0 }}>
            <div className="nb-title">{isToday ? "היום" : dayName(d)}</div>
            <div className="nb-date">
              {d.getDate()}.{d.getMonth() + 1}.{d.getFullYear()} · {hebrewDateLabel(leaf.date)}
            </div>
          </div>
          <span className="nb-pageno">{number}</span>
        </div>
        <PageWriter date={leaf.date} value={leaf.note} />
      </div>
    </div>
  );
});

/**
 * The page's text. Saves itself a moment after you stop, when you leave the
 * page, and when the notebook closes — there is no save button to forget.
 */
function PageWriter({ date, value }: { date: string; value: string }) {
  const [text, setText] = useState(value);
  const focused = useRef(false);
  const pending = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    if (!focused.current) setText(value);
  }, [value]);

  const commit = () => {
    clearTimeout(timer.current);
    if (pending.current === null) return;
    actions.setDayNote(date, pending.current);
    pending.current = null;
  };
  useEffect(() => () => commit(), []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <textarea
      className="nb-write"
      value={text}
      placeholder="לכתוב כאן…"
      aria-label={`היומן, ${date}`}
      onFocus={() => (focused.current = true)}
      onBlur={() => {
        focused.current = false;
        commit();
      }}
      onChange={(e) => {
        setText(e.target.value);
        pending.current = e.target.value;
        clearTimeout(timer.current);
        timer.current = setTimeout(commit, 600);
      }}
    />
  );
}
