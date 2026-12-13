import { useEffect, useState, useSyncExternalStore } from "react";
import {
  academicDoneText,
  cachedAcademic,
  digestState,
  isDigestDone,
  loadAcademic,
  onDigestChange,
  refreshAcademic,
  toggleDigestDone,
  type AcademicData,
  type AcademicItem,
  type AcademicKind,
} from "../lib/digest";
import { addDays, dayName, daysUntil, formatDayMonth, fromISO, startOfWeek, toISO } from "../lib/util";
import { useToast } from "./ui";
import { IconCheck } from "./icons";

export const KIND_META: Record<AcademicKind, { label: string; emoji: string; color: string }> = {
  hw: { label: "תרגיל", emoji: "📝", color: "#60a5fa" },
  project: { label: "פרויקט / עבודה", emoji: "📦", color: "#a78bfa" },
  exam: { label: "מבחן", emoji: "🎯", color: "#f87171" },
  quiz: { label: "בוחן", emoji: "⏱️", color: "#fb923c" },
  lab: { label: "מעבדה / דו״ח", emoji: "🧪", color: "#34d399" },
  other: { label: "חשוב", emoji: "📌", color: "#facc15" },
};

const DOW = ["א", "ב", "ג", "ד", "ה", "ו", "ש"];

/** The one-word label on a deadline card. */
const KIND_SHORT: Record<AcademicKind, string> = {
  hw: "תרגיל",
  project: "עבודה",
  exam: "מבחן",
  quiz: "בוחן",
  lab: "מעבדה",
  other: "חשוב",
};

/** The cloud agent that sorts the calendar every two days. */
// Set VITE_AGENT_URL to the page of your own scheduled agent to show the 🤖 link.
const AGENT_URL: string = import.meta.env.VITE_AGENT_URL ?? "";

/** Re-read the calendar on open when the copy here is older than this. */
const STALE_MS = 6 * 3_600_000;

function useDigestKey() {
  return useSyncExternalStore(onDigestChange, digestState, digestState).key;
}

function ago(at?: number): string {
  if (!at) return "עוד לא";
  const min = Math.round((Date.now() - at) / 60_000);
  if (min < 1) return "עכשיו";
  if (min < 60) return `לפני ${min} דק׳`;
  const h = Math.round(min / 60);
  if (h < 24) return `לפני ${h} שע׳`;
  return `לפני ${Math.round(h / 24)} ימים`;
}

function countdown(iso: string): string {
  const n = daysUntil(iso);
  if (n === 0) return "היום";
  if (n === 1) return "מחר";
  if (n < 0) return n === -1 ? "אתמול" : `לפני ${-n} ימים`;
  return `עוד ${n} ימים`;
}

/**
 * 🎓 חודש אקדמי — only what the university expects from you: homework,
 * projects, exams. Same month grid as the full calendar, nothing else on it.
 */
export function AcademicMonth({
  anchor,
  weekStart,
  today,
  focus,
  onPick,
}: {
  anchor: Date;
  weekStart: number;
  today: string;
  focus: string;
  onPick: (iso: string) => void;
}) {
  const toast = useToast();
  const key = useDigestKey();
  const [data, setData] = useState<AcademicData | null>(() => cachedAcademic());
  const [busy, setBusy] = useState(false);
  useSyncExternalStore(onDigestChange, digestState, digestState); // re-render on ticks

  const refresh = async (quiet = false) => {
    setBusy(true);
    try {
      setData(await refreshAcademic());
      if (!quiet) toast.show("עודכן מהלמידה", "🎓");
    } catch {
      if (!quiet) toast.show("לא הצלחתי לרענן — נסו שוב", "⚠️");
    }
    setBusy(false);
  };

  useEffect(() => {
    if (!key) return;
    loadAcademic()
      .then((d) => {
        setData(d);
        if (d.hasCalendar && (!d.updatedAt || Date.now() - d.updatedAt > STALE_MS)) {
          void refresh(true);
        }
      })
      .catch(() => {
        /* offline — the cached copy is shown */
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!key) {
    return (
      <p className="acad-empty">
        🎓 החודש האקדמי מגיע מהסוכן — חברו קודם את דוח הבוקר בהגדרות.
      </p>
    );
  }

  const items = data?.items ?? [];
  const byDay = new Map<string, AcademicItem[]>();
  for (const i of items) byDay.set(i.date, [...(byDay.get(i.date) ?? []), i]);

  const month = anchor.getMonth();
  const start = startOfWeek(new Date(anchor.getFullYear(), month, 1), weekStart);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const rows = cells[35].getMonth() === month ? 42 : 35;

  const dayItems = byDay.get(focus) ?? [];
  const upcoming = items.filter((i) => i.date >= today && !isDigestDone(academicDoneText(i)));
  const kinds = [...new Set(items.map((i) => i.kind))];

  return (
    <div className="stack acad">
      <div className="acad-bar">
        <span className="tiny faint">
          🎓 מהלמידה · עודכן {ago(data?.updatedAt)}
          {data?.agentAt ? ` · סוכן ${ago(data.agentAt)}` : ""}
        </span>
        <span className="row" style={{ gap: 6 }}>
          <button className="chip sm" onClick={() => refresh()} disabled={busy}>
            {busy ? "מרענן…" : "🔄 רענון"}
          </button>
          {/* The full sort, by the agent, on demand: its page has a "Run now" button. */}
          {AGENT_URL && (
            <a className="chip sm" href={AGENT_URL} target="_blank" rel="noreferrer">
              🤖 סוכן
            </a>
          )}
        </span>
      </div>
      <p className="tiny faint" style={{ marginTop: -4 }}>
        🔄 קורא את הלמידה עכשיו · 🤖 פותח את הסוכן — שם ״Run now״ למיון מלא
      </p>

      <div>
        <div className="mo-dows">
          {Array.from({ length: 7 }, (_, i) => (
            <span className="mo-dow" key={i}>
              {DOW[(weekStart + i) % 7]}
            </span>
          ))}
        </div>
        <div className="month-grid">
          {cells.slice(0, rows).map((d) => {
            const iso = toISO(d);
            const list = byDay.get(iso) ?? [];
            const open = list.filter((i) => !isDigestDone(academicDoneText(i)));
            const main = open[0] ?? list[0];
            return (
              <button
                key={iso}
                className={[
                  "mo-day",
                  d.getMonth() === month ? "" : "out",
                  iso === today ? "today" : "",
                  iso === focus ? "on" : "",
                  open.length ? "has-event" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                style={main ? { ["--ev" as string]: KIND_META[main.kind].color } : undefined}
                onClick={() => onPick(iso)}
                aria-pressed={iso === focus}
                aria-label={`${dayName(d)} ${d.getDate()}${list.length ? ` · ${list.length}` : ""}`}
              >
                <span className="mo-num">{d.getDate()}</span>
                <span className="mo-dots">
                  {list.slice(0, 3).map((i) => (
                    <i key={i.uid} style={{ ["--d" as string]: KIND_META[i.kind].color }} />
                  ))}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {kinds.length > 0 && (
        <div className="acad-legend">
          {kinds.map((k) => (
            <span key={k}>
              <i style={{ background: KIND_META[k].color }} />
              {KIND_META[k].label}
            </span>
          ))}
        </div>
      )}

      <div className="acad-day">
        <b>
          {dayName(fromISO(focus))} {formatDayMonth(fromISO(focus))}
        </b>
        {dayItems.length ? (
          <ul>
            {dayItems.map((i) => (
              <AcademicRow key={i.uid} item={i} />
            ))}
          </ul>
        ) : (
          <span className="tiny faint">אין הגשות או מבחנים ביום הזה</span>
        )}
      </div>

      <div className="acad-day">
        <b>⏳ בקרוב</b>
        {upcoming.length ? (
          <ul>
            {upcoming.slice(0, 12).map((i) => (
              <AcademicRow key={i.uid} item={i} withDate />
            ))}
          </ul>
        ) : (
          <span className="tiny faint">
            {data?.hasCalendar === false ? "הלוח של הלמידה עוד לא מחובר." : "אין כרגע הגשות פתוחות 🎉"}
          </span>
        )}
      </div>
    </div>
  );
}

/** One deadline: tick it when it is handed in — the morning agent learns it too. */
export function AcademicRow({ item, withDate }: { item: AcademicItem; withDate?: boolean }) {
  // Subscribe here, not only in the parent: the week view does not listen to
  // ticks, so without this the V never appeared there.
  useSyncExternalStore(onDigestChange, digestState, digestState);
  const text = academicDoneText(item);
  const on = isDigestDone(text);
  const meta = KIND_META[item.kind];
  return (
    <li>
      <button
        className={`digest-check acad-row ${on ? "done" : ""}`}
        style={{ ["--dc" as string]: meta.color }}
        onClick={() => toggleDigestDone(text)}
        role="checkbox"
        aria-checked={on}
      >
        <span className="dc-box" aria-hidden>
          <IconCheck size={13} />
        </span>
        <span className="dc-text">
          <span className="acad-title">{item.title}</span>
          <span className="acad-meta">
            {item.course && <span>{item.course}</span>}
            {withDate && (
              <span className="acad-when">
                {formatDayMonth(fromISO(item.date))} · {countdown(item.date)}
              </span>
            )}
            {item.time && item.time !== "23:59" && <span>{item.time}</span>}
            {item.time === "23:59" && <span>עד סוף היום</span>}
          </span>
          {item.note && <span className="acad-note">{item.note}</span>}
        </span>
        <span className="acad-pill">{KIND_SHORT[item.kind]}</span>
      </button>
    </li>
  );
}
