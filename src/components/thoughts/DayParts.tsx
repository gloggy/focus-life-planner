import { useEffect, useRef, useState } from "react";
import { actions, useData } from "../../lib/store";
import type { DayPage, JournalEntry, Mood } from "../../lib/types";
import { MOODS, RITUALS, promptFor, type PromptSlot } from "../../lib/prompts";
import { hebrewDateLabel } from "../../lib/hebcal";
import { fromISO, relativeDay } from "../../lib/util";
import { Sheet } from "../Sheet";
import { JOURNAL_KINDS, JournalEditor } from "../JournalView";

export const kindMeta = (k: JournalEntry["kind"]) =>
  JOURNAL_KINDS.find((x) => x.value === k) || JOURNAL_KINDS[JOURNAL_KINDS.length - 1];

export function dayPageOf(days: DayPage[], date: string): DayPage | undefined {
  return days.find((d) => d.date === date);
}

/** Five faces. One tap sets it, a second tap on the same face clears it. */
export function MoodRow({ date, mood }: { date: string; mood?: Mood }) {
  return (
    <div className="mood-row" role="radiogroup" aria-label="מצב הרוח היום">
      {MOODS.map((m) => {
        const on = mood === m.value;
        return (
          <button
            key={m.value}
            className={`mood-btn ${on ? "on" : ""}`}
            style={{ ["--m" as string]: m.color }}
            onClick={() => actions.setDayMood(date, on ? undefined : m.value)}
            role="radio"
            aria-checked={on}
            aria-label={m.label}
          >
            <span className="mood-emoji">{m.emoji}</span>
            <span className="mood-label">{m.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * One question and its answer. Typing saves on its own — after a short pause,
 * and again when you leave the field — because a journal that asks you to
 * press שמירה is a journal where the last sentence gets lost.
 */
export function PromptField({
  date,
  slot,
  prompt,
  value,
}: {
  date: string;
  slot: PromptSlot;
  prompt: string;
  value: string;
}) {
  const [text, setText] = useState(value);
  const [saved, setSaved] = useState(false);
  const focused = useRef(false);
  const pending = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  // Follow outside changes (another device, the day sheet) unless mid-typing.
  useEffect(() => {
    if (!focused.current) setText(value);
  }, [value]);

  const commit = () => {
    clearTimeout(timer.current);
    if (pending.current === null) return;
    actions.setDayAnswer(date, slot.slot, prompt, pending.current);
    pending.current = null;
    setSaved(true);
  };

  // Leaving the screen mid-sentence still keeps the sentence.
  useEffect(() => () => commit(), []); // eslint-disable-line react-hooks/exhaustive-deps

  const lines = Math.max(slot.list ? 3 : 2, text.split("\n").length);

  return (
    <label className="prompt">
      <span className="prompt-head">
        <span className="prompt-label">
          {slot.emoji} {slot.label}
        </span>
        {saved && <span className="prompt-saved">נשמר ✓</span>}
      </span>
      <span className="prompt-q">{prompt}</span>
      <textarea
        className="prompt-input"
        value={text}
        rows={lines}
        placeholder={slot.list ? "1.\n2.\n3." : "כמה מילים זה מספיק…"}
        onFocus={() => {
          focused.current = true;
          setSaved(false);
        }}
        onBlur={() => {
          focused.current = false;
          commit();
        }}
        onChange={(e) => {
          const v = e.target.value;
          setText(v);
          setSaved(false);
          pending.current = v;
          clearTimeout(timer.current);
          timer.current = setTimeout(commit, 700);
        }}
      />
    </label>
  );
}

/** Free writing for the day, saved the same way as the prompts. */
export function DayNoteField({ date, value }: { date: string; value: string }) {
  const [text, setText] = useState(value);
  const focused = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const pending = useRef<string | null>(null);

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
      className="prompt-input free"
      value={text}
      rows={Math.max(3, text.split("\n").length)}
      placeholder="מה עוד עבר עליך היום…"
      onFocus={() => (focused.current = true)}
      onBlur={() => {
        focused.current = false;
        commit();
      }}
      onChange={(e) => {
        setText(e.target.value);
        pending.current = e.target.value;
        clearTimeout(timer.current);
        timer.current = setTimeout(commit, 700);
      }}
    />
  );
}

/** A moment as a small chip — the journal entries of the old יומן. */
export function MomentChip({
  entry,
  onOpen,
}: {
  entry: JournalEntry;
  onOpen: (e: JournalEntry) => void;
}) {
  const meta = kindMeta(entry.kind);
  return (
    <button
      className="moment-chip"
      style={{ ["--area" as string]: meta.color }}
      onClick={() => onOpen(entry)}
    >
      <span>{meta.emoji}</span>
      <span className="moment-chip-text">{entry.title}</span>
    </button>
  );
}

/**
 * Any day, opened: its mood, all four questions (with the wording they had on
 * that day), free writing and moments. Reading and editing are the same
 * screen here — a past day is short enough that a separate edit mode would be
 * a step for nothing.
 */
export function DaySheet({ date, onClose }: { date: string; onClose: () => void }) {
  const data = useData();
  const page = dayPageOf(data.days, date);
  const moments = data.journal.filter((e) => e.date === date);
  const [openEntry, setOpenEntry] = useState<JournalEntry | null>(null);
  const [newMoment, setNewMoment] = useState(false);

  const slots = [...RITUALS.morning, ...RITUALS.evening];
  const d = fromISO(date);

  return (
    <Sheet title={`${relativeDay(date)} · ${d.getDate()}.${d.getMonth() + 1}`} onClose={onClose}>
      <p className="tiny faint" style={{ marginTop: -6 }}>
        {hebrewDateLabel(date)}
      </p>

      <MoodRow date={date} mood={page?.mood} />

      {slots.map((slot) => {
        const answer = page?.answers.find((a) => a.slot === slot.slot);
        return (
          <PromptField
            key={slot.slot}
            date={date}
            slot={slot}
            prompt={answer?.prompt ?? promptFor(slot, date)}
            value={answer?.text ?? ""}
          />
        );
      })}

      <div className="prompt">
        <span className="prompt-label">✏️ כתיבה חופשית</span>
        <DayNoteField date={date} value={page?.note ?? ""} />
      </div>

      <div className="row between">
        <span className="tiny faint" style={{ fontWeight: 800 }}>
          רגעים מהיום
        </span>
        <button className="add-btn" onClick={() => setNewMoment(true)}>
          + רגע
        </button>
      </div>
      {moments.length > 0 && (
        <div className="moment-chips">
          {moments.map((e) => (
            <MomentChip key={e.id} entry={e} onOpen={setOpenEntry} />
          ))}
        </div>
      )}

      {openEntry && <JournalEditor entry={openEntry} onClose={() => setOpenEntry(null)} />}
      {newMoment && <JournalEditor draftDate={date} onClose={() => setNewMoment(false)} />}
    </Sheet>
  );
}
