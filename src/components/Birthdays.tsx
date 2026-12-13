import { useMemo, useState } from "react";
import { actions, useData } from "../lib/store";
import type { Birthday } from "../lib/types";
import { ageOn, birthISO, nextBirthday, nextHebrewBirthday } from "../lib/selectors";
import { hebrewAgeOn, hebrewBirthLabel } from "../lib/hebcal";
import { HE_MONTHS, PALETTE, addDaysISO, dayName, fromISO, todayISO } from "../lib/util";
import { Sheet } from "./Sheet";
import { ConfirmButton, Empty, Field, SectionTitle, Switch, useToast } from "./ui";
import { IconPlus } from "./icons";

const RELATIONS = ["אמא", "אבא", "אח", "אחות", "סבא", "סבתא", "בן זוג", "בת זוג", "דוד", "דודה", "חבר", "חברה"];

/** A steady colour per person, so the same face is the same colour everywhere. */
function colorFor(name: string): string {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

/** Up to two letters: "אמא" → "א", "דני כהן" → "דכ". */
function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return parts[0][0] + parts[1][0];
  return parts[0]?.[0] ?? "?";
}

function daysUntil(iso: string): number {
  return Math.round((fromISO(iso).getTime() - fromISO(todayISO()).getTime()) / 86_400_000);
}

function untilLabel(iso: string): string {
  const n = daysUntil(iso);
  if (n === 0) return "היום 🎉";
  if (n === 1) return "מחר";
  if (n < 7) return `בעוד ${n} ימים`;
  if (n < 14) return "בשבוע הבא";
  if (n <= 60) return `בעוד ${n} ימים`;
  return `בעוד ${Math.round(n / 30)} חודשים`;
}

export function Avatar({ b, size = 44 }: { b: Birthday; size?: number }) {
  return (
    <span
      className="bday-avatar"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.4,
        ["--c" as string]: colorFor(b.name),
      }}
      aria-hidden="true"
    >
      {initials(b.name)}
    </span>
  );
}

interface Upcoming {
  b: Birthday;
  iso: string;
  hebrew: boolean;
  age?: number;
}

/**
 * ימי הולדת — the people, not the dates.
 *
 * Built around the question you actually have: whose is next, and how soon.
 * The next one is a big card with a countdown; the coming month is its own
 * short list (that is when you still have time to buy something); and the whole
 * year reads month by month like the calendar on a fridge. A birthday can also
 * carry its Hebrew date, gift ideas, and a reminder a day or a week ahead.
 */
export function BirthdaysView() {
  const data = useData();
  const [editing, setEditing] = useState<Birthday | null>(null);
  const [adding, setAdding] = useState(false);
  const today = todayISO();

  // Every occasion — the ordinary birthday and, where asked, the Hebrew one.
  const upcoming = useMemo(() => {
    const out: Upcoming[] = [];
    for (const b of data.birthdays) {
      const iso = nextBirthday(b, today);
      out.push({ b, iso, hebrew: false, age: ageOn(b, iso) });
      const heb = nextHebrewBirthday(b, today);
      const born = birthISO(b);
      if (heb && born) out.push({ b, iso: heb, hebrew: true, age: hebrewAgeOn(born, heb) });
    }
    return out.sort((x, y) => x.iso.localeCompare(y.iso));
  }, [data.birthdays, today]);

  const todays = upcoming.filter((u) => u.iso === today);
  const next = upcoming.find((u) => u.iso > today);
  const soon = upcoming.filter((u) => u.iso > today && u.iso <= addDaysISO(today, 30) && u !== next);

  // The year, month by month, starting from this month.
  const nowMonth = fromISO(today).getMonth() + 1;
  const byMonth = Array.from({ length: 12 }, (_, i) => ((nowMonth - 1 + i) % 12) + 1).map((m) => ({
    month: m,
    list: [...data.birthdays]
      .filter((b) => b.month === m)
      .sort((a, b) => a.day - b.day),
  }));

  if (!data.birthdays.length) {
    return (
      <div className="stack">
        <Empty
          emoji="🎂"
          title="עוד לא הוספת ימי הולדת"
          text="משפחה וחברים — התאריך נשמר פעם אחת ומופיע בלו״ז כל שנה, עם הגיל, התזכורת ורעיונות למתנה."
          action={
            <button className="btn primary" onClick={() => setAdding(true)}>
              הוספת יום הולדת
            </button>
          }
        />
        {adding && <BirthdayEditor onClose={() => setAdding(false)} />}
      </div>
    );
  }

  return (
    <div className="stack">
      {/* ---- today, if it is someone's day ---- */}
      {todays.map((u) => (
        <button
          key={`${u.b.id}-${u.hebrew}`}
          className="bday-today"
          onClick={() => setEditing(u.b)}
        >
          <span className="bday-confetti" aria-hidden="true">🎉</span>
          <Avatar b={u.b} size={64} />
          <span className="bday-today-title">
            היום {u.hebrew ? "יום ההולדת העברי" : "יום ההולדת"} של {u.b.name}!
          </span>
          {u.age !== undefined && <span className="bday-today-age">{u.age}</span>}
          {u.b.notes && <span className="bday-gift">🎁 {u.b.notes}</span>}
        </button>
      ))}

      {/* ---- the next one, big ---- */}
      {next && (
        <button className="bday-next" onClick={() => setEditing(next.b)}>
          <span className="bday-next-label">הבא בתור</span>
          <span className="bday-next-row">
            <Avatar b={next.b} size={58} />
            <span className="grow" style={{ minWidth: 0 }}>
              <span className="bday-next-name">{next.b.name}</span>
              <span className="tiny faint" style={{ display: "block" }}>
                {next.hebrew ? "🕯️ יום הולדת עברי · " : ""}
                {dayName(fromISO(next.iso))} · {fromISO(next.iso).getDate()}.
                {fromISO(next.iso).getMonth() + 1}
                {next.b.relation ? ` · ${next.b.relation}` : ""}
              </span>
            </span>
            <span className="bday-count">
              <b>{daysUntil(next.iso)}</b>
              <span>{daysUntil(next.iso) === 1 ? "יום" : "ימים"}</span>
            </span>
          </span>
          {next.age !== undefined && (
            <span className="bday-turns">
              {next.hebrew ? "גיל עברי" : "גיל"} {next.age}
            </span>
          )}
          {next.b.notes && <span className="bday-gift">🎁 {next.b.notes}</span>}
        </button>
      )}

      {/* ---- the coming month ---- */}
      {soon.length > 0 && (
        <>
          <SectionTitle title="⏳ בחודש הקרוב" count={soon.length} />
          <div className="stack" style={{ gap: 8 }}>
            {soon.map((u) => (
              <BdayRow
                key={`${u.b.id}-${u.hebrew}`}
                b={u.b}
                iso={u.iso}
                hebrew={u.hebrew}
                age={u.age}
                onOpen={setEditing}
              />
            ))}
          </div>
        </>
      )}

      {/* ---- the whole year, like the calendar on the fridge ---- */}
      <SectionTitle
        title="📅 כל השנה"
        count={data.birthdays.length}
        action={
          <button className="add-btn" onClick={() => setAdding(true)}>
            + יום הולדת
          </button>
        }
      />
      <div className="bday-year">
        {byMonth
          .filter((m) => m.list.length)
          .map((m) => (
            <div className="bday-month" key={m.month}>
              <div className="bday-month-name">{HE_MONTHS[m.month - 1]}</div>
              {m.list.map((b) => (
                <button className="bday-line" key={b.id} onClick={() => setEditing(b)}>
                  <span className="bday-day">{b.day}</span>
                  <Avatar b={b} size={30} />
                  <span className="grow bday-line-name">
                    {b.name}
                    {b.relation && <span className="tiny faint"> · {b.relation}</span>}
                  </span>
                  {b.hebrew && <span title="גם יום הולדת עברי">🕯️</span>}
                  {b.notes && <span title={b.notes}>🎁</span>}
                </button>
              ))}
            </div>
          ))}
      </div>

      <button className="fab" onClick={() => setAdding(true)} aria-label="יום הולדת חדש">
        <IconPlus size={24} />
      </button>

      {(adding || editing) && (
        <BirthdayEditor
          birthday={editing || undefined}
          onClose={() => {
            setAdding(false);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function BdayRow({
  b,
  iso,
  hebrew,
  age,
  onOpen,
}: {
  b: Birthday;
  iso: string;
  hebrew: boolean;
  age?: number;
  onOpen: (b: Birthday) => void;
}) {
  const d = fromISO(iso);
  return (
    <button className="bday-row" onClick={() => onOpen(b)}>
      <span className="bday-date">
        <b>{d.getDate()}</b>
        <span>{HE_MONTHS[d.getMonth()].slice(0, 3)}</span>
      </span>
      <Avatar b={b} size={40} />
      <span className="grow" style={{ minWidth: 0 }}>
        <span className="row-title">
          {b.name}
          {hebrew && <span className="tiny faint"> · עברי 🕯️</span>}
        </span>
        <span className="tiny faint" style={{ display: "block" }}>
          {untilLabel(iso)}
          {age !== undefined ? ` · גיל ${age}` : ""}
          {b.relation ? ` · ${b.relation}` : ""}
        </span>
      </span>
      {b.notes && <span title={b.notes}>🎁</span>}
    </button>
  );
}

const REMIND_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 0, label: "ביום עצמו" },
  { value: 1, label: "יום לפני" },
  { value: 7, label: "שבוע לפני" },
];

export function BirthdayEditor({
  birthday,
  onClose,
}: {
  birthday?: Birthday;
  onClose: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState(birthday?.name ?? "");
  const [relation, setRelation] = useState(birthday?.relation ?? "");
  const [day, setDay] = useState(birthday?.day ?? 1);
  const [month, setMonth] = useState(birthday?.month ?? fromISO(todayISO()).getMonth() + 1);
  const [year, setYear] = useState(birthday?.year ? String(birthday.year) : "");
  const [hebrew, setHebrew] = useState(!!birthday?.hebrew);
  const [notes, setNotes] = useState(birthday?.notes ?? "");
  const [remind, setRemind] = useState<number[]>(() => [
    ...(birthday ? (birthday.remind ? [0] : []) : [0, 1]),
    ...(birthday?.remindBefore || []),
  ]);

  const yearNum = /^\d{4}$/.test(year) ? Number(year) : undefined;
  const validYear = yearNum && yearNum > 1900 && yearNum <= new Date().getFullYear();
  const daysInMonth = new Date(2024, month, 0).getDate(); // 2024: Feb has 29
  const canSave = name.trim().length > 0 && day >= 1 && day <= daysInMonth;
  const hebLabel =
    validYear && hebrew
      ? hebrewBirthLabel(
          `${yearNum}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
        )
      : "";

  const toggleRemind = (v: number) =>
    setRemind((r) => (r.includes(v) ? r.filter((x) => x !== v) : [...r, v].sort()));

  const save = () => {
    if (!canSave) return;
    const payload = {
      name: name.trim(),
      month,
      day,
      year: validYear ? yearNum : undefined,
      relation: relation.trim() || undefined,
      hebrew: hebrew && !!validYear,
      notes: notes.trim() || undefined,
      remind: remind.includes(0),
      remindBefore: remind.filter((x) => x > 0),
    };
    if (birthday) actions.updateBirthday(birthday.id, payload);
    else actions.addBirthday(payload);
    toast.show(birthday ? "עודכן" : "נוסף ללו״ז", "🎂");
    onClose();
  };

  return (
    <Sheet
      title={birthday ? "עריכת יום הולדת" : "יום הולדת חדש"}
      onClose={onClose}
      footer={
        <>
          {birthday && (
            <ConfirmButton
              label="מחיקה"
              onConfirm={() => {
                actions.deleteBirthday(birthday.id);
                toast.show("נמחק", "🗑️");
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
      <Field label="של מי?">
        <input
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="לדוגמה: אמא"
        />
      </Field>

      <Field label="קרבה">
        <div className="chip-wrap">
          {RELATIONS.map((r) => (
            <button
              key={r}
              className={`chip sm ${relation === r ? "on" : ""}`}
              onClick={() => setRelation(relation === r ? "" : r)}
            >
              {r}
            </button>
          ))}
        </div>
        <input
          className="input"
          value={RELATIONS.includes(relation) ? "" : relation}
          onChange={(e) => setRelation(e.target.value)}
          placeholder="או משהו אחר…"
          style={{ marginTop: 6 }}
        />
      </Field>

      {/* Day and month are what matter every year; the year is optional and
          only buys the age (and the Hebrew date). */}
      <div className="bday-date-fields">
        <Field label="יום">
          <select className="select" value={day} onChange={(e) => setDay(Number(e.target.value))}>
            {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </Field>
        <Field label="חודש">
          <select
            className="select"
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
          >
            {HE_MONTHS.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </select>
        </Field>
        <Field label="שנה" hint="לא חובה">
          <input
            className="input"
            inputMode="numeric"
            value={year}
            onChange={(e) => setYear(e.target.value.replace(/\D/g, "").slice(0, 4))}
            placeholder="1968"
          />
        </Field>
      </div>

      <Switch
        checked={hebrew && !!validYear}
        onChange={(v) => validYear && setHebrew(v)}
        label="גם יום הולדת עברי"
        hint={
          !validYear
            ? "צריך את שנת הלידה כדי לחשב את התאריך העברי"
            : hebLabel
              ? `נולד/ה ב־${hebLabel} — יסומן גם בתאריך הזה בכל שנה`
              : "יסומן בלו״ז גם לפי התאריך העברי"
        }
      />

      <Field label="תזכורת" hint="התראה ב־09:00">
        <div className="chip-wrap">
          {REMIND_OPTIONS.map((o) => (
            <button
              key={o.value}
              className={`chip ${remind.includes(o.value) ? "on" : ""}`}
              onClick={() => toggleRemind(o.value)}
              aria-pressed={remind.includes(o.value)}
            >
              🔔 {o.label}
            </button>
          ))}
        </div>
      </Field>

      <Field label="🎁 רעיונות למתנה" hint="מופיע בכרטיס כשהיום מתקרב">
        <textarea
          className="textarea"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="ספר בישול, כרטיסים להצגה…"
          style={{ minHeight: 64 }}
        />
      </Field>
    </Sheet>
  );
}
