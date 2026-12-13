import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { actions } from "../lib/store";
import type { ClassSlot, Settings } from "../lib/types";
import { parseTimetable, type ParsedClass } from "../lib/timetableParse";
import { minutesToTime, timeToMinutes } from "../lib/util";
import { Sheet } from "./Sheet";
import { useToast } from "./ui";
import { kindOf } from "./Timetable";

const DOW = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
const STEP = 30; // print rows are half-hours, so 10:30 starts land on a row

function fmtDate(iso?: string): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  return `${d}.${m}.${y}`;
}

function title(settings: Settings): string {
  return settings.termName?.trim() || "מערכת שעות";
}

/** Total weekly hours, for the summary line. */
export function weeklyHours(classes: ClassSlot[]): number {
  const mins = classes.reduce(
    (n, c) => n + Math.max(0, (timeToMinutes(c.end) ?? 0) - (timeToMinutes(c.start) ?? 0)),
    0,
  );
  return Math.round((mins / 60) * 10) / 10;
}

/**
 * The timetable as text — one day per block, one class per line, the columns
 * separated by "|" so it stays readable when pasted into WhatsApp, a note or an
 * email, and lines up in a monospace font.
 */
export function timetableText(classes: ClassSlot[], settings: Settings): string {
  const lines: string[] = [`🎓 ${title(settings)}`];
  if (settings.termStart || settings.termEnd) {
    lines.push(`(${fmtDate(settings.termStart)} – ${fmtDate(settings.termEnd)})`);
  }
  const days = [...new Set(classes.map((c) => c.day))].sort((a, b) => a - b);
  for (const d of days) {
    lines.push("", `📅 יום ${DOW[d]}`);
    for (const c of classes.filter((x) => x.day === d)) {
      const parts = [`${c.start}–${c.end}`, c.title, kindOf(c.kind).label];
      if (c.location) parts.push(c.location);
      if (c.teacher) parts.push(c.teacher);
      lines.push(`• ${parts.join(" | ")}`);
    }
  }
  lines.push(
    "",
    `סה״כ: ${classes.length} שיעורים · ${weeklyHours(classes)} שעות בשבוע · ${days.length} ימי לימוד`,
  );
  return lines.join("\n");
}

/**
 * The printable sheet: an A4-landscape table like the one the university
 * hands out — hours down the side, days across, each class a merged cell in
 * its colour — followed by the full list. Rendered into its own root and shown
 * only by the print stylesheet, so the rest of the app never reaches paper.
 */
export function PrintSheet({
  classes,
  settings,
  onDone,
}: {
  classes: ClassSlot[];
  settings: Settings;
  onDone: () => void;
}) {
  useEffect(() => {
    const done = () => onDone();
    window.addEventListener("afterprint", done);
    // Give the portal a frame to paint before the print dialog snapshots it.
    const t = window.setTimeout(() => window.print(), 250);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("afterprint", done);
    };
  }, [onDone]);

  const used = [...new Set(classes.map((c) => c.day))];
  const days = [...new Set([0, 1, 2, 3, 4, ...used])].sort((a, b) => a - b);
  const starts = classes.map((c) => timeToMinutes(c.start) ?? 0);
  const ends = classes.map((c) => timeToMinutes(c.end) ?? 0);
  const from = Math.min(8 * 60, ...starts.map((m) => Math.floor(m / 60) * 60));
  const to = Math.max(18 * 60, ...ends.map((m) => Math.ceil(m / 60) * 60));
  const rows = Array.from({ length: (to - from) / STEP }, (_, i) => from + i * STEP);

  // Which class starts in each (day, row); which cells are covered by one.
  const startAt = new Map<string, ClassSlot>();
  const covered = new Set<string>();
  for (const c of classes) {
    const s = Math.round(((timeToMinutes(c.start) ?? from) - from) / STEP);
    const e = Math.max(s + 1, Math.round(((timeToMinutes(c.end) ?? from) - from) / STEP));
    if (startAt.has(`${c.day}:${s}`)) continue; // an overlap prints once
    startAt.set(`${c.day}:${s}`, c);
    for (let r = s + 1; r < e; r++) covered.add(`${c.day}:${r}`);
  }
  const span = (c: ClassSlot) => {
    const s = Math.round(((timeToMinutes(c.start) ?? from) - from) / STEP);
    const e = Math.max(s + 1, Math.round(((timeToMinutes(c.end) ?? from) - from) / STEP));
    return e - s;
  };

  return createPortal(
    <div className="print-sheet" dir="rtl">
      <header className="ps-head">
        <h1>{title(settings)}</h1>
        {(settings.termStart || settings.termEnd) && (
          <span>
            {fmtDate(settings.termStart)} – {fmtDate(settings.termEnd)}
          </span>
        )}
      </header>

      <table className="ps-table">
        <thead>
          <tr>
            <th className="ps-hour">שעה</th>
            {days.map((d) => (
              <th key={d}>{DOW[d]}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((m, r) => (
            <tr key={m} className={m % 60 === 0 ? "ps-full" : "ps-half"}>
              {m % 60 === 0 && (
                <td className="ps-hour" rowSpan={2}>
                  {minutesToTime(m)}–{minutesToTime(m + 60)}
                </td>
              )}
              {days.map((d) => {
                const key = `${d}:${r}`;
                if (covered.has(key)) return null;
                const c = startAt.get(key);
                if (!c) return <td key={key} />;
                const color = c.color || kindOf(c.kind).color;
                return (
                  <td
                    key={key}
                    rowSpan={span(c)}
                    className="ps-class"
                    style={{ ["--c" as string]: color }}
                  >
                    <b>{c.title}</b>
                    <span>
                      {kindOf(c.kind).label} · {c.start}–{c.end}
                    </span>
                    {c.location && <span>{c.location}</span>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <pre className="ps-text">{timetableText(classes, settings)}</pre>
    </div>,
    document.body,
  );
}

// ---------------------------------------------------------------------------
/**
 * The other direction: paste a timetable as text and get every class created
 * at once. The preview is live, so what will be added is visible — and what
 * could not be read is listed rather than guessed at.
 */
export function PasteSheet({
  existing,
  onClose,
}: {
  existing: ClassSlot[];
  onClose: () => void;
}) {
  const toast = useToast();
  const [text, setText] = useState("");
  const [replace, setReplace] = useState(false);
  const parsed = useMemo(() => parseTimetable(text), [text]);

  const isDup = (c: ParsedClass) =>
    !replace && existing.some((e) => e.day === c.day && e.start === c.start && e.title === c.title);
  const fresh = parsed.classes.filter((c) => !isDup(c));

  const commit = () => {
    if (!fresh.length) return;
    if (replace) for (const e of existing) actions.deleteClass(e.id);
    for (const c of fresh) actions.addClass(c);
    toast.show(`נוספו ${fresh.length} שיעורים למערכת`, "🎓");
    onClose();
  };

  return (
    <Sheet
      title="הדבקת מערכת מטקסט"
      onClose={onClose}
      footer={
        <button className="btn primary grow" disabled={!fresh.length} onClick={commit}>
          {fresh.length ? `הוספת ${fresh.length} שיעורים` : "הוספה"}
        </button>
      }
    >
      <p className="small muted" style={{ margin: 0 }}>
        מדביקים את המערכת כמו שהיא — שורה לכל שיעור, כותרת לכל יום, או טבלה שהועתקה מגיליון.
      </p>
      <textarea
        className="textarea paste-area"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={`יום ראשון
10:00-12:00 תקשורת אופטית (הרצאה) בניין 604
12:00-13:00 תרגול תקשורת אופטית

שני 10-12 מכניקה סטטיסטית, ד״ר לוי`}
        rows={8}
      />

      {existing.length > 0 && (
        <div className="row" style={{ gap: 6 }}>
          <button className={`chip grow ${!replace ? "on" : ""}`} onClick={() => setReplace(false)}>
            ➕ להוסיף למערכת הקיימת
          </button>
          <button className={`chip grow ${replace ? "on" : ""}`} onClick={() => setReplace(true)}>
            🔄 להחליף אותה
          </button>
        </div>
      )}

      {text.trim() && (
        <div className="paste-preview">
          <div className="tiny faint" style={{ fontWeight: 800 }}>
            {parsed.classes.length
              ? `זוהו ${parsed.classes.length} שיעורים${
                  parsed.classes.length - fresh.length
                    ? ` · ${parsed.classes.length - fresh.length} כבר קיימים`
                    : ""
                }`
              : "עוד לא זוהה שיעור — צריך יום ושעות, למשל: ראשון 10:00-12:00 שם הקורס"}
          </div>
          {DOW.map((dayName, d) => {
            const list = parsed.classes.filter((c) => c.day === d);
            if (!list.length) return null;
            return (
              <div key={d} className="paste-day">
                <b>יום {dayName}</b>
                {list.map((c, i) => (
                  <span key={i} className={isDup(c) ? "dup" : ""}>
                    {c.start}–{c.end} · {c.title} · {kindOf(c.kind).label}
                    {c.location ? ` · ${c.location}` : ""}
                    {c.teacher ? ` · ${c.teacher}` : ""}
                  </span>
                ))}
              </div>
            );
          })}
          {parsed.skipped.length > 0 && (
            <div className="paste-day skipped">
              <b>לא הצלחתי לקרוא:</b>
              {parsed.skipped.slice(0, 6).map((l, i) => (
                <span key={i}>{l}</span>
              ))}
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
}
