import { useEffect, useState } from "react";
import { actions, useData, useSettings } from "../lib/store";
import type { ClassKind, ClassSlot } from "../lib/types";
import { sortedClasses } from "../lib/selectors";
import { PALETTE, minutesToTime, nowMinutes, timeToMinutes } from "../lib/util";
import { Sheet } from "./Sheet";
import { PasteSheet, PrintSheet, timetableText } from "./TimetableExport";
import { ColorPicker, Collapsible, ConfirmButton, Empty, Field, useToast } from "./ui";
import { AreaPicker } from "./pickers";
import { IconPin, IconPlus } from "./icons";

const DOW = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
const DOW_SHORT = ["א", "ב", "ג", "ד", "ה", "ו", "ש"];

/**
 * Each kind has a colour of its own, so a glance at the grid says what KIND of
 * hour it is before the name is read: a lecture is not a lab. A course can
 * still be given its own colour, and then that wins.
 */
const KINDS: Array<{ value: ClassKind; label: string; emoji: string; color: string }> = [
  { value: "lecture", label: "הרצאה", emoji: "🎓", color: "#7c6cff" },
  { value: "exercise", label: "תרגול", emoji: "✏️", color: "#38bdf8" },
  { value: "lab", label: "מעבדה", emoji: "🔬", color: "#34d399" },
  { value: "meeting", label: "פגישה", emoji: "🤝", color: "#fb923c" },
  { value: "other", label: "אחר", emoji: "📚", color: "#94a3b8" },
];

export function kindOf(kind: ClassKind) {
  return KINDS.find((k) => k.value === kind) ?? KINDS[4];
}

/** A course keeps its own colour; without one it takes its kind's. */
function classVars(c: ClassSlot, areaColor?: string) {
  return {
    ["--area" as string]: c.color || kindOf(c.kind).color || areaColor || "var(--accent)",
  };
}

/** One hour = one row, the way a printed מערכת שעות is drawn. */
const ROW = 46;
const HOUR = 60;
/** The grid always covers at least this, so it reads as a table and not a sliver. */
const DAY_FROM = 9 * HOUR;
const DAY_TO = 20 * HOUR;

/**
 * מערכת שעות — the week that repeats.
 *
 * Everything else in לו״ז is dated; this is the one grid that is the same every
 * week, which is why it gets its own zoom level instead of being typed in as
 * fourteen separate events. What is entered here shows up on the day it falls
 * on, inside the day and week views, for as long as the semester runs.
 */
export function Timetable() {
  const data = useData();
  const settings = useSettings();
  const toast = useToast();
  const [editing, setEditing] = useState<ClassSlot | null>(null);
  const [draftDay, setDraftDay] = useState<number | null>(null);
  const [printing, setPrinting] = useState(false);
  const [pasting, setPasting] = useState(false);

  // The now-line has to keep moving; a minute is as precise as this grid gets.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const classes = sortedClasses(data);

  // א–ה always, the way the university prints it — a free day is part of the
  // picture, not something to hide. Friday and Saturday join only if something
  // is actually on them.
  const usedDays = [...new Set(classes.map((c) => c.day))].sort((a, b) => a - b);
  const days = [...new Set([0, 1, 2, 3, 4, ...usedDays])].sort((a, b) => a - b);

  const starts = classes.map((c) => timeToMinutes(c.start) ?? 0);
  const ends = classes.map((c) => timeToMinutes(c.end) ?? 0);
  const from = Math.min(DAY_FROM, ...starts.map((m) => Math.floor(m / HOUR) * HOUR));
  const to = Math.max(DAY_TO, ...ends.map((m) => Math.ceil(m / HOUR) * HOUR));
  const hours = Array.from({ length: (to - from) / HOUR }, (_, i) => from + i * HOUR);
  const px = (min: number) => ((min - from) / HOUR) * ROW;

  // Where "now" sits, and in which column — the line is drawn on today's day
  // only, because on a repeating week that is the one day it is true of.
  const nowMin = nowMinutes();
  const nowDay = now.getDay();
  const nowVisible = nowMin >= from && nowMin <= to;

  // ---- now / next: the question you open a timetable to answer ----
  const todays = classes.filter((c) => c.day === nowDay);
  const current = todays.find(
    (c) => (timeToMinutes(c.start) ?? 0) <= nowMin && nowMin < (timeToMinutes(c.end) ?? 0),
  );
  const laterToday = todays.find((c) => (timeToMinutes(c.start) ?? 0) > nowMin);
  const nextDay = [1, 2, 3, 4, 5, 6, 7]
    .map((k) => (nowDay + k) % 7)
    .find((d) => classes.some((c) => c.day === d));
  const upNext = laterToday ?? (nextDay !== undefined ? classes.find((c) => c.day === nextDay) : undefined);
  const inMin = laterToday ? (timeToMinutes(laterToday.start) ?? 0) - nowMin : 0;

  const text = () => timetableText(classes, settings);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text());
      toast.show("המערכת הועתקה", "📋");
    } catch {
      toast.show("ההעתקה לא הצליחה", "⚠️");
    }
  };
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const share = async () => {
    try {
      await navigator.share({ title: settings.termName || "מערכת שעות", text: text() });
    } catch {
      /* closed the share sheet */
    }
  };

  return (
    <div className="stack">
      {classes.length === 0 ? (
        <Empty
          emoji="🎓"
          title="אין עדיין מערכת שעות"
          text="מוסיפים את הקורסים פעם אחת — הם יופיעו בכל שבוע, ביום ובשעה שלהם, גם בתצוגת היום והשבוע."
          action={
            <div className="stack" style={{ gap: 8 }}>
              <button className="btn primary" onClick={() => setPasting(true)}>
                📥 הדבקת המערכת מטקסט
              </button>
              <button className="btn ghost" onClick={() => setDraftDay(0)}>
                הוספת שיעור אחד
              </button>
            </div>
          }
        />
      ) : (
        <>
          <div className="tt-head">
            <div className="tt-head-name">{settings.termName?.trim() || "מערכת שעות"}</div>
            {(current || upNext) && (
              <button className="tt-head-next" onClick={() => setEditing(current ?? upNext!)}>
                <span
                  className="tt-now-dot"
                  style={{
                    ["--area" as string]:
                      (current ?? upNext)!.color || kindOf((current ?? upNext)!.kind).color,
                  }}
                />
                <span className="tiny faint">{current ? "עכשיו:" : "השיעור הבא:"}</span>
                <b>{(current ?? upNext)!.title}</b>
                <span className="tiny faint">
                  {current
                    ? `עד ${current.end}`
                    : laterToday
                      ? inMin < 60
                        ? `בעוד ${inMin} דק׳`
                        : `היום ב־${laterToday.start}`
                      : `יום ${DOW[upNext!.day]} ב־${upNext!.start}`}
                  {(current ?? upNext)!.location ? ` · ${(current ?? upNext)!.location}` : ""}
                </span>
              </button>
            )}
          </div>

          <div className="tt-wrap">
            <div className="tt-grid" style={{ ["--cols" as string]: days.length }}>
              <div className="tt-dow tt-corner">שעה</div>
              {/* The header is also how a class is added to that day — it is
                  the one place in the column that is never covered. */}
              {days.map((d) => (
                <button
                  className={`tt-dow ${d === nowDay ? "today" : ""}`}
                  key={`h${d}`}
                  onClick={() => setDraftDay(d)}
                  aria-label={`הוספת שיעור ביום ${DOW[d]}`}
                >
                  <span className="tt-dow-full">{DOW[d]}</span>
                  <span className="tt-dow-short">{DOW_SHORT[d]}</span>
                  <span className="tt-dow-plus">+</span>
                </button>
              ))}

              {/* The hour column: one labelled band per row, like the printed
                  sheet — not ticks on an axis. */}
              <div className="tt-gutter">
                {hours.map((m) => (
                  <div className="tt-hour" key={m}>
                    <span className="tt-hour-full">
                      {minutesToTime(m)}–{minutesToTime(m + HOUR)}
                    </span>
                    <span className="tt-hour-short">{minutesToTime(m)}</span>
                  </div>
                ))}
              </div>

              {days.map((d) => {
                const list = classes.filter((c) => c.day === d);
                return (
                  <div className={`tt-col ${d === nowDay ? "today" : ""}`} key={`c${d}`}>
                    {hours.map((m) => (
                      <div className="tt-slot" key={m} />
                    ))}
                    {list.length === 0 && <span className="tt-free">חופשי</span>}
                    {nowVisible && d === nowDay && (
                      <span
                        className="tt-now"
                        style={{ top: px(nowMin) }}
                        aria-label={`השעה ${minutesToTime(nowMin)}`}
                      >
                        <b className="tt-now-pill tabular">{minutesToTime(nowMin)}</b>
                      </span>
                    )}
                    {list.map((c) => {
                      const st = timeToMinutes(c.start) ?? from;
                      const en = Math.max(timeToMinutes(c.end) ?? st + HOUR, st + 30);
                      const area = data.areas.find((a) => a.id === c.areaId);
                      const tall = en - st >= 90;
                      // Clamp the name to what the block can actually show, so
                      // a short block never ends in half a cut-off line.
                      const lines = Math.max(
                        1,
                        Math.min(5, Math.floor((px(en) - px(st) - 21) / 14.5)),
                      );
                      return (
                        <button
                          className="tt-class"
                          key={c.id}
                          onClick={() => setEditing(c)}
                          style={{
                            ...classVars(c, area?.color),
                            ["--lines" as string]: lines,
                            top: px(st),
                            height: px(en) - px(st),
                          }}
                        >
                          <span className="tt-name">{c.title}</span>
                          <span className="tt-time">
                            {c.start}–{c.end}
                          </span>
                          {/* A one-hour block has no room for a third line —
                              the row list underneath has the full details. */}
                          {c.location && tall && <span className="tt-where">{c.location}</span>}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>

          {/* The list is the readable version of the same week — and on a phone
              it is often the one you actually want. */}
          <Collapsible label="🎓 רשימת הקורסים" badge={classes.length}>
            {usedDays.map((d) => {
              const list = classes.filter((c) => c.day === d);
              if (!list.length) return null;
              return (
                <div className="stack" style={{ gap: 8 }} key={`l${d}`}>
                  <div className="day-kind">יום {DOW[d]}</div>
                  {list.map((c) => (
                    <ClassRow key={c.id} slot={c} onOpen={setEditing} />
                  ))}
                </div>
              );
            })}
          </Collapsible>
        </>
      )}

      {/* Outside these dates the timetable stays off the calendar, so it does
          not repeat into the summer. Both are optional. */}
      <Collapsible label="📆 תקופת הסמסטר" defaultOpen={false}>
        <Field label="שם הסמסטר" hint="מופיע ככותרת מעל המערכת">
          <input
            className="input"
            value={settings.termName ?? ""}
            onChange={(e) => actions.setSetting("termName", e.target.value || undefined)}
            placeholder="סמסטר א׳"
          />
        </Field>
        <div className="grid-2">
          <Field label="מתחיל">
            <input
              className="input"
              type="date"
              value={settings.termStart ?? ""}
              onChange={(e) =>
                actions.setSetting("termStart", e.target.value || undefined)
              }
            />
          </Field>
          <Field label="נגמר">
            <input
              className="input"
              type="date"
              value={settings.termEnd ?? ""}
              onChange={(e) => actions.setSetting("termEnd", e.target.value || undefined)}
            />
          </Field>
        </div>
        <p className="tiny faint">
          בלי תאריכים המערכת מופיעה בכל שבוע. עם תאריכים היא תיעלם מהלו״ז מחוץ
          לסמסטר — והקורסים יישמרו לסמסטר הבא.
        </p>
      </Collapsible>

      <div className="tt-actions">
        <button className="tt-action" onClick={() => setPasting(true)}>
          📥 הדבקה מטקסט
        </button>
        {classes.length > 0 && (
          <>
            <button className="tt-action" onClick={() => setPrinting(true)}>
              🖨️ הדפסה
            </button>
            <button className="tt-action" onClick={() => void copy()}>
              📋 העתקה
            </button>
            {canShare && (
              <button className="tt-action" onClick={() => void share()}>
                ↗️ שיתוף
              </button>
            )}
          </>
        )}
      </div>

      {pasting && <PasteSheet existing={classes} onClose={() => setPasting(false)} />}

      <button
        className="fab"
        onClick={() => setDraftDay(usedDays[0] ?? 0)}
        aria-label="שיעור חדש"
      >
        <IconPlus size={24} />
      </button>

      {printing && (
        <PrintSheet classes={classes} settings={settings} onDone={() => setPrinting(false)} />
      )}

      {(editing || draftDay !== null) && (
        <ClassEditor
          slot={editing || undefined}
          draftDay={draftDay ?? 0}
          onClose={() => {
            setEditing(null);
            setDraftDay(null);
          }}
        />
      )}
    </div>
  );
}

/** One class as a row — used in the course list and inside a day in לו״ז. */
export function ClassRow({
  slot,
  onOpen,
}: {
  slot: ClassSlot;
  onOpen: (c: ClassSlot) => void;
}) {
  const kind = kindOf(slot.kind);
  const color = slot.color || kind.color;
  return (
    <button
      className="row-item tinted"
      onClick={() => onOpen(slot)}
      style={{ ["--area" as string]: color }}
    >
      <div
        style={{
          width: 4,
          alignSelf: "stretch",
          borderRadius: 4,
          background: color,
          flex: "none",
        }}
      />
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="row-title">
          {kind.emoji} {slot.title}
        </div>
        <div className="row-meta">
          <span className="tabular" style={{ color: "var(--text-dim)" }}>
            {slot.start}–{slot.end}
          </span>
          <span>{kind.label}</span>
          {slot.location && (
            <span className="row" style={{ gap: 3 }}>
              <IconPin size={12} />
              {slot.location}
            </span>
          )}
          {slot.teacher && <span>{slot.teacher}</span>}
        </div>
      </div>
    </button>
  );
}

export function ClassEditor({
  slot,
  draftDay = 0,
  onClose,
}: {
  slot?: ClassSlot;
  draftDay?: number;
  onClose: () => void;
}) {
  const data = useData();
  const toast = useToast();
  const [title, setTitle] = useState(slot?.title ?? "");
  const [kind, setKind] = useState<ClassKind>(slot?.kind ?? "lecture");
  const [day, setDay] = useState(slot?.day ?? draftDay);
  const [start, setStart] = useState(slot?.start ?? "10:00");
  const [end, setEnd] = useState(slot?.end ?? "12:00");
  const [location, setLocation] = useState(slot?.location ?? "");
  const [teacher, setTeacher] = useState(slot?.teacher ?? "");
  const [color, setColor] = useState(slot?.color ?? kindOf(slot?.kind ?? "lecture").color);
  /** Once a colour is picked by hand, changing the kind stops overwriting it. */
  const [ownColor, setOwnColor] = useState(
    !!slot?.color && slot.color !== kindOf(slot.kind).color,
  );
  const [areaId, setAreaId] = useState<string | undefined>(slot?.areaId);

  const canSave =
    title.trim().length > 0 &&
    !!start &&
    !!end &&
    (timeToMinutes(end) ?? 0) > (timeToMinutes(start) ?? 0);

  const save = () => {
    if (!canSave) return;
    const payload = {
      title: title.trim(),
      kind,
      day,
      start,
      end,
      location: location.trim() || undefined,
      teacher: teacher.trim() || undefined,
      color,
      areaId,
    };
    if (slot) actions.updateClass(slot.id, payload);
    else actions.addClass(payload);
    toast.show(slot ? "השיעור עודכן" : "השיעור נוסף למערכת", "🎓");
    onClose();
  };

  return (
    <Sheet
      title={slot ? "עריכת שיעור" : "שיעור חדש"}
      onClose={onClose}
      footer={
        <>
          {slot && (
            <ConfirmButton
              label="מחיקה"
              onConfirm={() => {
                actions.deleteClass(slot.id);
                toast.show("השיעור נמחק", "🗑️");
                onClose();
              }}
              className="btn danger"
            />
          )}
          <button className="btn primary grow" onClick={save} disabled={!canSave}>
            שמירה
          </button>
        </>
      }
    >
      <Field label="שם הקורס">
        <input
          className="input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="לדוגמה: אלקטרומגנטיות"
        />
      </Field>

      <Field label="יום">
        <div className="row" style={{ gap: 6 }}>
          {DOW_SHORT.map((label, i) => (
            <button
              key={i}
              className={`chip grow ${day === i ? "on" : ""}`}
              style={{ justifyContent: "center", padding: 0 }}
              onClick={() => setDay(i)}
              aria-pressed={day === i}
            >
              {label}
            </button>
          ))}
        </div>
      </Field>

      <div className="grid-2">
        <Field label="משעה">
          <input
            className="input"
            type="time"
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </Field>
        <Field label="עד שעה">
          <input
            className="input"
            type="time"
            value={end}
            onChange={(e) => setEnd(e.target.value)}
          />
        </Field>
      </div>

      <Field label="סוג">
        <div className="row wrap" style={{ gap: 6 }}>
          {KINDS.map((k) => (
            <button
              key={k.value}
              className={`chip ${kind === k.value ? "on" : ""}`}
              style={
                kind === k.value
                  ? {
                      background: `${k.color}26`,
                      borderColor: k.color,
                      color: "var(--text)",
                    }
                  : undefined
              }
              onClick={() => {
                setKind(k.value);
                if (!ownColor) setColor(k.color);
              }}
              aria-pressed={kind === k.value}
            >
              <span className="dot" style={{ background: k.color }} />
              {k.emoji} {k.label}
            </button>
          ))}
        </div>
      </Field>

      <div className="grid-2">
        <Field label="איפה" hint="בניין, כיתה">
          <input
            className="input"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="בניין 604, חדר 12"
          />
        </Field>
        <Field label="מרצה">
          <input
            className="input"
            value={teacher}
            onChange={(e) => setTeacher(e.target.value)}
            placeholder="שם המרצה"
          />
        </Field>
      </div>

      <Field label="צבע" hint="ברירת המחדל היא הצבע של סוג השיעור — אפשר לבחור אחר">
        <ColorPicker
          value={color}
          onChange={(c) => {
            setColor(c);
            setOwnColor(c !== kindOf(kind).color);
          }}
          colors={PALETTE}
        />
      </Field>

      <Field label="תחום">
        <AreaPicker areas={data.areas} value={areaId} onChange={setAreaId} />
      </Field>

      {/* The מערכת tab is gone, so the way to hide it lives where it shows. */}
      {slot && (
        <button
          className="btn ghost block"
          onClick={() => {
            actions.setSetting("hideClasses", true);
            toast.show("המערכת הוסתרה מהלו״ז — אפשר להחזיר בהגדרות", "🙈");
            onClose();
          }}
        >
          🙈 הסתרת כל המערכת מהלו״ז
        </button>
      )}
    </Sheet>
  );
}
