// ---------------------------------------------------------------------------
// The daily page's questions.
//
// The shape follows what the journaling research and the apps built on it
// agree on:
//  • Morning = intention + gratitude; evening = what went well + what you
//    learned (the Stoic / Five-Minute-Journal split).
//  • "Three good things" is the one evening prompt with the strongest
//    evidence behind it (Seligman et al., 2005: effects still measurable six
//    months later), so it is always there, only its wording changes.
//  • The same question every day stops working — people habituate to it — so
//    each slot rotates through a pool, picked by the date: stable within a
//    day, different tomorrow.
// ---------------------------------------------------------------------------
import type { Mood } from "./types";
import { seededIndex } from "./util";

export type Ritual = "morning" | "evening";

export interface PromptSlot {
  slot: string;
  label: string;
  emoji: string;
  pool: string[];
  /** Short answers read better as a numbered list. */
  list?: boolean;
}

export const RITUALS: Record<Ritual, PromptSlot[]> = {
  morning: [
    {
      slot: "am-gratitude",
      label: "תודה",
      emoji: "🙏",
      pool: [
        "על מה אני מודה הבוקר?",
        "מי עשה לי טוב לאחרונה — ולא אמרתי לו?",
        "דבר קטן שיש לי ושאני לוקח כמובן מאליו…",
        "מה טוב בחיים שלי עכשיו, דווקא עכשיו?",
        "איזה אדם אני שמח שיש בחיים שלי, ולמה?",
        "משהו שהגוף שלי מאפשר לי לעשות, ואני מודה עליו…",
        "רגע מאתמול שאני רוצה לשמור…",
      ],
    },
    {
      slot: "am-intent",
      label: "כוונה",
      emoji: "🎯",
      pool: [
        "מה הדבר האחד שיהפוך את היום לטוב?",
        "איך אני רוצה להרגיש בסוף היום?",
        "מה אני לא דוחה היום?",
        "מה הצעד הכי קטן שיקדם אותי במשהו חשוב?",
        "במה אני הולך להיות טוב היום?",
        "מה עלול להפריע היום — ומה אעשה אז?",
        "אם היום היה מצליח, מה היה קורה בו?",
      ],
    },
  ],
  evening: [
    {
      slot: "pm-good",
      label: "שלושה דברים טובים",
      emoji: "✨",
      list: true,
      pool: [
        "שלושה דברים טובים שקרו היום — ולמה הם קרו?",
        "שלושה רגעים מהיום שאני רוצה לזכור…",
        "שלושה דברים שהלכו טוב היום, גם קטנים…",
        "שלושה דברים שעשו לי טוב היום…",
      ],
    },
    {
      slot: "pm-learn",
      label: "לקח",
      emoji: "💡",
      pool: [
        "מה למדתי היום?",
        "מה הייתי עושה אחרת?",
        "מה הפתיע אותי היום?",
        "על מה אני גאה בעצמי היום?",
        "מה היה קשה היום, ומה זה מלמד אותי?",
        "מה אני לוקח איתי למחר?",
        "איפה הייתי במיטבי היום?",
      ],
    },
  ],
};

/** The question a slot asks on a given date. */
export function promptFor(slot: PromptSlot, date: string): string {
  return slot.pool[seededIndex(`${date}:${slot.slot}`, slot.pool.length)];
}

/** Morning until three in the afternoon, evening after. */
export function currentRitual(date = new Date()): Ritual {
  return date.getHours() < 15 ? "morning" : "evening";
}

/** Five faces, one tap — logged on the bad days too, which is the point. */
export const MOODS: Array<{ value: Mood; emoji: string; label: string; color: string }> = [
  { value: 1, emoji: "😞", label: "קשה", color: "#f87171" },
  { value: 2, emoji: "😕", label: "לא משהו", color: "#fb923c" },
  { value: 3, emoji: "😐", label: "בסדר", color: "#fbbf24" },
  { value: 4, emoji: "🙂", label: "טוב", color: "#a3e635" },
  { value: 5, emoji: "😄", label: "מעולה", color: "#34d399" },
];

export function moodMeta(m?: Mood) {
  return m ? MOODS[m - 1] : undefined;
}
