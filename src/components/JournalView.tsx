import { useState } from "react";
import { actions, useData } from "../lib/store";
import type { JournalEntry, JournalKind } from "../lib/types";
import { formatDayMonth, fromISO, relativeDay, todayISO } from "../lib/util";
import { Sheet } from "./Sheet";
import { ConfirmButton, Field, useToast } from "./ui";
import { AreaPicker, DatePicker } from "./pickers";
import { IconEdit, IconStar } from "./icons";

/**
 * Each kind carries its own colour. What a card IS should be readable before
 * you read a word of it — and a screen where every card is the same grey (or
 * the same topic colour) tells you nothing at a glance.
 */
export const JOURNAL_KINDS: Array<{
  value: JournalKind;
  label: string;
  emoji: string;
  color: string;
}> = [
  { value: "book", label: "ספר", emoji: "📚", color: "#a78bfa" },
  { value: "family", label: "משפחה", emoji: "👨‍👩‍👧", color: "#34d399" },
  { value: "friends", label: "חברים", emoji: "🤝", color: "#22d3ee" },
  { value: "experience", label: "חוויה", emoji: "✨", color: "#f472b6" },
  { value: "achievement", label: "הישג", emoji: "🏆", color: "#fbbf24" },
  { value: "trip", label: "טיול", emoji: "✈️", color: "#38bdf8" },
  { value: "insight", label: "תובנה", emoji: "💡", color: "#fb923c" },
  { value: "other", label: "אחר", emoji: "🔖", color: "#8b93b5" },
];

/** The colour of a captured idea — one shelf, one colour. */
export const IDEA_COLOR = "#facc15";

const kindMeta = (k: JournalKind) =>
  JOURNAL_KINDS.find((x) => x.value === k) || JOURNAL_KINDS[JOURNAL_KINDS.length - 1];

export function JournalEditor({
  entry,
  draftKind,
  draftDate,
  startEditing,
  onClose,
}: {
  entry?: JournalEntry;
  draftKind?: JournalKind;
  /** A new moment added from a past day lands on that day. */
  draftDate?: string;
  /** Opened straight after capture: go to the form, not the read view. */
  startEditing?: boolean;
  onClose: () => void;
}) {
  const data = useData();
  const toast = useToast();
  // An existing entry opens as something to read; a new one opens as the form.
  const [edit, setEdit] = useState(!entry || !!startEditing);
  const [kind, setKind] = useState<JournalKind>(entry?.kind ?? draftKind ?? "experience");
  const [title, setTitle] = useState(entry?.title ?? "");
  const [body, setBody] = useState(entry?.body ?? "");
  const [date, setDate] = useState<string | undefined>(
    entry?.date ?? draftDate ?? todayISO(),
  );
  const [rating, setRating] = useState<number>(entry?.rating ?? 0);
  const [tags, setTags] = useState(entry?.tags.join(", ") ?? "");
  const [areaId, setAreaId] = useState<string | undefined>(entry?.areaId);

  const canSave = title.trim().length > 0 && !!date;

  const placeholder: Record<JournalKind, string> = {
    book: "סיימתי את הספר…",
    family: "ארוחת שישי עם כל המשפחה",
    friends: "נפגשנו אחרי חודשיים",
    experience: "משהו שלא אשכח מהיום",
    achievement: "מה השגתי?",
    trip: "לאן נסענו?",
    insight: "מה הבנתי היום?",
    other: "מה קרה?",
  };

  const save = () => {
    if (!canSave || !date) return;
    const payload = {
      kind,
      title: title.trim(),
      body: body.trim() || undefined,
      date,
      rating: rating || undefined,
      tags: tags
        .split(",")
        .map((t) => t.trim().replace(/^#/, ""))
        .filter(Boolean),
      areaId,
    };
    if (entry) actions.updateJournalEntry(entry.id, payload);
    else actions.addJournalEntry(payload);
    toast.show(entry ? "הרשומה עודכנה" : "נשמר ביומן", kindMeta(kind).emoji);
    if (entry) setEdit(false);
    else onClose();
  };

  // ---- reading an existing entry ----
  if (entry && !edit) {
    const meta = kindMeta(entry.kind);
    const area = data.areas.find((a) => a.id === entry.areaId);
    return (
      <Sheet
        title={meta.label}
        onClose={onClose}
        footer={
          <>
            <ConfirmButton
              label="מחיקה"
              onConfirm={() => {
                actions.deleteJournalEntry(entry.id);
                toast.show("הרשומה נמחקה", "🗑️");
                onClose();
              }}
              className="btn danger"
            />
            <button className="btn primary grow" onClick={() => setEdit(true)}>
              <IconEdit size={17} /> עריכה
            </button>
          </>
        }
      >
        <article className="read">
          <div className="row" style={{ gap: 10 }}>
            <span className="read-emoji">{meta.emoji}</span>
            <div className="grow" style={{ minWidth: 0 }}>
              <h3 className="read-title">{entry.title}</h3>
              <div className="tiny faint">
                {formatDayMonth(fromISO(entry.date))} · {relativeDay(entry.date)}
              </div>
            </div>
          </div>

          {entry.rating ? (
            <div style={{ color: "var(--warn)", fontSize: 15 }}>
              {"★".repeat(entry.rating)}
              <span style={{ color: "var(--text-faint)" }}>
                {"★".repeat(5 - entry.rating)}
              </span>
            </div>
          ) : null}

          {entry.body && <p className="read-body">{entry.body}</p>}

          {(area || entry.tags.length > 0) && (
            <div className="row wrap read-meta">
              {area && (
                <span className="tag" style={{ background: `${area.color}22`, color: area.color }}>
                  {area.icon} {area.name}
                </span>
              )}
              {entry.tags.map((t) => (
                <span className="tag" key={t}>
                  #{t}
                </span>
              ))}
            </div>
          )}
        </article>
      </Sheet>
    );
  }

  return (
    <Sheet
      title={entry ? "עריכת רשומה" : "מה קרה?"}
      onClose={onClose}
      footer={
        <>
          {entry && (
            <button className="btn ghost" onClick={() => setEdit(false)}>
              ביטול
            </button>
          )}
          <button className="btn primary grow" onClick={save} disabled={!canSave}>
            {entry ? "שמירה" : "שמירה ביומן"}
          </button>
        </>
      }
    >
      <Field label="סוג">
        <div className="row wrap" style={{ gap: 6 }}>
          {JOURNAL_KINDS.map((k) => (
            <button
              key={k.value}
              className={`chip ${kind === k.value ? "on" : ""}`}
              onClick={() => setKind(k.value)}
            >
              {k.emoji} {k.label}
            </button>
          ))}
        </div>
      </Field>

      <Field label="מה קרה?">
        <input
          className="input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={placeholder[kind]}
        />
      </Field>

      <Field label="פירוט" hint="מה הרגשת, מי היה שם, מה תרצה לזכור מזה">
        <textarea
          className="textarea"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="הפרטים שיחזירו אותך לרגע הזה…"
          style={{ minHeight: 130 }}
        />
      </Field>

      <DatePicker value={date} onChange={setDate} allowClear={false} />

      <Field label="כמה זה היה טוב?" hint="לא חובה">
        <div className="row" style={{ gap: 6 }}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              className={`chip grow ${rating >= n ? "on" : ""}`}
              style={{
                justifyContent: "center",
                ...(rating >= n ? { color: "var(--warn)" } : {}),
              }}
              onClick={() => setRating(rating === n ? 0 : n)}
              aria-label={`${n} כוכבים`}
            >
              <IconStar size={15} />
            </button>
          ))}
        </div>
      </Field>

      <Field label="תגיות" hint="מופרדות בפסיק">
        <input
          className="input"
          value={tags}
          onChange={(e) => setTags(e.target.value)}
          placeholder="ספרים, שבת, ים"
        />
      </Field>

      <Field label="תחום">
        <AreaPicker areas={data.areas} value={areaId} onChange={setAreaId} />
      </Field>
    </Sheet>
  );
}
