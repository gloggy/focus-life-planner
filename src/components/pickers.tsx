import type { Area, Priority, ReminderOffset, Repeat } from "../lib/types";
import {
  PRIORITY_COLOR,
  PRIORITY_LABEL,
  REMINDER_LABEL,
  REPEAT_LABEL,
  addDaysISO,
  areaVars,
  gradAttr,
  nextFridayISO,
  todayISO,
} from "../lib/util";
import { Field } from "./ui";

export function PriorityPicker({
  value,
  onChange,
}: {
  value: Priority;
  onChange: (p: Priority) => void;
}) {
  return (
    <div className="row" style={{ gap: 8 }}>
      {([3, 2, 1] as Priority[]).map((p) => (
        <button
          key={p}
          className={`chip grow ${p === value ? "on" : ""}`}
          style={
            p === value
              ? {
                  background: `${PRIORITY_COLOR[p]}22`,
                  borderColor: PRIORITY_COLOR[p],
                  color: "var(--text)",
                  justifyContent: "center",
                }
              : { justifyContent: "center" }
          }
          onClick={() => onChange(p)}
        >
          <span className="dot" style={{ background: PRIORITY_COLOR[p] }} />
          {PRIORITY_LABEL[p]}
        </button>
      ))}
    </div>
  );
}

/**
 * Areas as a grid of squares, not a scrolling rail — every option is visible
 * at once, so picking one is a glance instead of a hunt.
 */
/**
 * The topic as a row of small coloured circles — the compact form used where
 * the topic is a two-tap decision rather than a form field.
 */
export function AreaCircles({
  areas,
  value,
  onChange,
  allowNone = true,
}: {
  areas: Area[];
  value?: string;
  onChange: (id: string | undefined) => void;
  allowNone?: boolean;
}) {
  return (
    <div className="scroll-x area-circles">
      {allowNone && (
        <button
          className={`area-circle ${!value ? "on" : ""}`}
          style={{ ["--area" as string]: "var(--area-none)" }}
          onClick={() => onChange(undefined)}
          aria-pressed={!value}
          aria-label="ללא תחום"
          title="כללי"
        >
          🗂️
        </button>
      )}
      {areas.map((a) => (
        <button
          key={a.id}
          className={`area-circle ${value === a.id ? "on" : ""}`}
          data-grad={gradAttr(a)}
          style={areaVars(a)}
          onClick={() => onChange(value === a.id ? undefined : a.id)}
          aria-pressed={value === a.id}
          aria-label={a.name}
          title={a.name}
        >
          {a.icon}
        </button>
      ))}
    </div>
  );
}

export function AreaPicker({
  areas,
  value,
  onChange,
  allowNone = true,
}: {
  areas: Area[];
  value?: string;
  onChange: (id: string | undefined) => void;
  allowNone?: boolean;
}) {
  return (
    <div className="area-squares">
      {allowNone && (
        <button
          className={`area-square ${!value ? "on" : ""}`}
          style={{ ["--area" as string]: "var(--text-faint)" }}
          onClick={() => onChange(undefined)}
        >
          <span className="sq-icon">🗂️</span>
          <span className="sq-name">כללי</span>
        </button>
      )}
      {areas.map((a) => (
        <button
          key={a.id}
          className={`area-square ${value === a.id ? "on" : ""}`}
          data-grad={gradAttr(a)}
          style={areaVars(a)}
          onClick={() => onChange(a.id)}
        >
          <span className="sq-icon">{a.icon}</span>
          <span className="sq-name">{a.name}</span>
        </button>
      ))}
    </div>
  );
}

/** Date field with היום / מחר shortcuts. */
export function DatePicker({
  label = "תאריך",
  value,
  onChange,
  allowClear = true,
}: {
  label?: string;
  value?: string;
  onChange: (iso: string | undefined) => void;
  allowClear?: boolean;
}) {
  const today = todayISO();
  const tomorrow = addDaysISO(today, 1);
  const friday = nextFridayISO();
  return (
    <Field label={label}>
      <div className="row" style={{ gap: 8 }}>
        <button
          className={`chip ${value === today ? "on" : ""}`}
          onClick={() => onChange(today)}
        >
          היום
        </button>
        <button
          className={`chip ${value === tomorrow ? "on" : ""}`}
          onClick={() => onChange(tomorrow)}
        >
          מחר
        </button>
        {/* "השבוע" means the coming Friday — the app's convention for a
            mission that has to happen this week without a day of its own. */}
        <button
          className={`chip ${value === friday ? "on" : ""}`}
          onClick={() => onChange(friday)}
        >
          השבוע
        </button>
        {allowClear && value && (
          <button className="chip" onClick={() => onChange(undefined)}>
            נקה
          </button>
        )}
      </div>
      <input
        className="input"
        type="date"
        value={value || ""}
        onChange={(e) => onChange(e.target.value || undefined)}
      />
    </Field>
  );
}

export function ReminderPicker({
  value,
  onChange,
}: {
  value: ReminderOffset;
  onChange: (r: ReminderOffset) => void;
}) {
  const options: ReminderOffset[] = ["none", "at", "10m", "30m", "1h", "3h", "1d"];
  return (
    <Field label="תזכורת">
      <select
        className="select"
        value={value}
        onChange={(e) => onChange(e.target.value as ReminderOffset)}
      >
        {options.map((o) => (
          <option key={o} value={o}>
            {REMINDER_LABEL[o]}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function RepeatPicker({
  value,
  onChange,
}: {
  value: Repeat;
  onChange: (r: Repeat) => void;
}) {
  const labels = REPEAT_LABEL;
  return (
    <Field label="חזרתיות">
      <select
        className="select"
        value={value}
        onChange={(e) => onChange(e.target.value as Repeat)}
      >
        {(Object.keys(labels) as Repeat[]).map((o) => (
          <option key={o} value={o}>
            {labels[o]}
          </option>
        ))}
      </select>
    </Field>
  );
}
