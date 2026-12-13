import type { Area, AppData, Habit, HabitTier, NoteCategory, Quote, Settings } from "./types";
import { uid } from "./util";

/**
 * The five life areas from the user's sketch, plus מטרות. Areas are fully
 * editable in-app — this is only what a fresh install starts with.
 */
export function defaultAreas(): Area[] {
  return [
    { id: "area-fitness", name: "כושר", icon: "🏋️", color: "#f97316", kind: "custom", order: 0 },
    { id: "area-study", name: "לימודים", icon: "📚", color: "#60a5fa", kind: "custom", order: 1 },
    { id: "area-work", name: "עבודה", icon: "💼", color: "#34d399", kind: "custom", order: 2 },
    { id: "area-invest", name: "השקעות", icon: "📈", color: "#fbbf24", kind: "custom", order: 3 },
    { id: "area-goals", name: "מטרות", icon: "🎯", color: "#a78bfa", kind: "goals", order: 4 },
  ];
}

/** The seeded יוזמה area, removed in v30 — kept only so its id can be found. */
export const RETIRED_INITIATIVE_ID = "area-initiative";

/**
 * Classic, public-domain lines to start the collection, tagged השראה / מוסר.
 * All replaceable — the user's own quotes are the point.
 */
export function defaultQuotes(): Quote[] {
  const base = Date.now();
  // [text, author, source, tag]
  const raw: Array<[string, string, string | undefined, string]> = [
    // ---- השראה ----
    ["אם אין אני לי, מי לי? וכשאני לעצמי, מה אני? ואם לא עכשיו, אימתי?", "הלל הזקן", "פרקי אבות א׳", "השראה"],
    ["אם תרצו, אין זו אגדה.", "בנימין זאב הרצל", undefined, "השראה"],
    ["מסע של אלף מילין מתחיל בצעד אחד.", "לאו דזה", "דאו דה צ׳ינג", "השראה"],
    ["היום קצר והמלאכה מרובה.", "רבי טרפון", "פרקי אבות ב׳", "השראה"],
    ["הנופל שבע פעמים — קם שמונה.", "פתגם יפני", undefined, "השראה"],
    ["דע את עצמך.", "כתובת במקדש דלפי", undefined, "השראה"],
    ["הזמן הוא הדבר היקר ביותר שאדם יכול להוציא.", "תיאופרסטוס", undefined, "השראה"],
    ["לא הביישן למד, ולא הקפדן מלמד.", "הלל הזקן", "פרקי אבות ב׳", "השראה"],
    ["איזהו חכם? הלומד מכל אדם.", "בן זומא", "פרקי אבות ד׳", "השראה"],

    // ---- מוסר ----
    ["לא עליך המלאכה לגמור, ולא אתה בן חורין להיבטל ממנה.", "רבי טרפון", "פרקי אבות ב׳", "מוסר"],
    ["מה ששנוא עליך — אל תעשה לחברך.", "הלל הזקן", "תלמוד בבלי, שבת ל״א", "מוסר"],
    ["איזהו גיבור? הכובש את יצרו.", "בן זומא", "פרקי אבות ד׳", "מוסר"],
    ["איזהו עשיר? השמח בחלקו.", "בן זומא", "פרקי אבות ד׳", "מוסר"],
    ["במקום שאין אנשים — השתדל להיות איש.", "הלל הזקן", "פרקי אבות ב׳", "מוסר"],
    ["אל תדין את חברך עד שתגיע למקומו.", "הלל הזקן", "פרקי אבות ב׳", "מוסר"],
    ["הוי מקבל את כל האדם בסבר פנים יפות.", "שמאי", "פרקי אבות א׳", "מוסר"],
    ["אמור מעט — ועשה הרבה.", "שמאי", "פרקי אבות א׳", "מוסר"],
    ["סייג לחוכמה — שתיקה.", "רבי עקיבא", "פרקי אבות ג׳", "מוסר"],
    ["כל המקיים נפש אחת — כאילו קיים עולם מלא.", "משנה", "סנהדרין ד׳", "מוסר"],
    ["הוי זהיר במצווה קלה כבחמורה.", "רבי יהודה הנשיא", "פרקי אבות ב׳", "מוסר"],
  ];
  return raw.map(([text, author, source, tag], i) => ({
    id: `q-seed-${i}`,
    text,
    author,
    source,
    tags: [tag],
    favorite: false,
    createdAt: base - i * 1000,
  }));
}

/**
 * The suggested habit library, grouped by tier. Used both to seed a fresh
 * install and to power "ספריית ההרגלים" for anyone who already has data.
 */
export interface HabitSuggestion {
  key: string; // stable id so we can tell what the user already added
  title: string;
  icon: string;
  color: string;
  tier: HabitTier;
  days?: number[];
  target?: number;
  unit?: string;
  areaId?: string;
  hint: string;
}

export const HABIT_LIBRARY: HabitSuggestion[] = [
  // ---- בסיסי: קטן, יומיומי, כמעט בלתי אפשרי לפספס ----
  {
    key: "water",
    title: "שתיית מים",
    icon: "💧",
    color: "#22d3ee",
    tier: "basic",
    target: 8,
    unit: "כוסות",
    hint: "8 כוסות ביום — לוחצים +1 בכל פעם",
  },
  {
    key: "teeth",
    title: "צחצוח שיניים",
    icon: "🪥",
    color: "#60a5fa",
    tier: "basic",
    target: 2,
    unit: "פעמים",
    hint: "בוקר וערב",
  },
  {
    key: "bed",
    title: "סידור המיטה",
    icon: "🛏️",
    color: "#a78bfa",
    tier: "basic",
    hint: "הניצחון הראשון של היום, בדקה אחת",
  },
  {
    key: "read",
    title: "קריאה",
    icon: "📖",
    color: "#f472b6",
    tier: "basic",
    hint: "10 עמודים ביום זה ספר בחודש",
  },

  // ---- דורש כוונה ----
  {
    key: "workout",
    title: "אימון",
    icon: "🏋️",
    color: "#fb7185",
    tier: "basic",
    days: [0, 2, 4],
    areaId: "area-fitness",
    hint: "ימים קבועים בשבוע",
  },
  {
    key: "learn",
    title: "ללמוד דבר חדש",
    icon: "🧠",
    color: "#34d399",
    tier: "basic",
    areaId: "area-study",
    hint: "משהו אחד חדש כל יום — מאמר, סרטון, פרק",
  },
  {
    key: "puzzle",
    title: "פתרון תשחץ",
    icon: "🧩",
    color: "#fbbf24",
    tier: "basic",
    hint: "אימון למוח שגם מהנה",
  },
  {
    key: "steps",
    title: "10,000 צעדים",
    icon: "🚶",
    color: "#4ade80",
    tier: "basic",
    areaId: "area-fitness",
    hint: "הליכה יומית",
  },

  // ---- הרגלים שמשנים את היום, עדיין הרגלים ולא פעולות ----
  // רשימת הפעולות is the user's own list by definition, so nothing here is
  // suggested at that tier any more.
  {
    key: "sleep23",
    title: "שינה לפני 23:00",
    icon: "😴",
    color: "#7c6cff",
    tier: "basic",
    hint: "ההרגל שמשפר את כל השאר",
  },
  {
    key: "meditate",
    title: "מדיטציה",
    icon: "🧘",
    color: "#22d3ee",
    tier: "basic",
    target: 10,
    unit: "דקות",
    hint: "10 דקות של שקט",
  },
  {
    key: "noscreen",
    title: "שעה בלי מסכים לפני השינה",
    icon: "📵",
    color: "#fb923c",
    tier: "basic",
    hint: "הטלפון נשאר בחדר אחר",
  },
  {
    key: "journal",
    title: "כתיבה ביומן",
    icon: "✍️",
    color: "#f472b6",
    tier: "basic",
    hint: "משפט אחד על היום שהיה",
  },
];

export function habitFromSuggestion(s: HabitSuggestion): Habit {
  return {
    id: uid(),
    title: s.title,
    icon: s.icon,
    color: s.color,
    tier: s.tier,
    days: s.days ?? [],
    target: s.target,
    unit: s.unit,
    areaId: s.areaId,
    createdAt: Date.now(),
  };
}

export function defaultHabits(): Habit[] {
  return HABIT_LIBRARY.map((s, i) => ({
    ...habitFromSuggestion(s),
    id: `habit-${s.key}`,
    order: i,
    createdAt: Date.now() - i,
  }));
}

/**
 * The starting note categories. Fixed ids, so two phones that both start from
 * the defaults sync into one set instead of two.
 */
export function defaultNoteCategories(): NoteCategory[] {
  const at = 0;
  return [
    { id: "cat-ideas", icon: "bulb", name: "אישי ורעיונות", emoji: "💡", color: "#4ade80", style: "plain", order: 0, createdAt: at },
    { id: "cat-todo", icon: "checklist", name: "משימות וסידורים", emoji: "📝", color: "#60a5fa", style: "dots", order: 1, createdAt: at },
    { id: "cat-study", icon: "briefcase", name: "עבודה ולימודים", emoji: "💼", color: "#fbbf24", style: "grid", order: 2, createdAt: at },
    { id: "cat-vault", icon: "lock", name: "מידע שמור", emoji: "🔒", color: "#c084fc", style: "plain", order: 3, createdAt: at },
    { id: "cat-thoughts", icon: "thought", name: "מחשבות", emoji: "💭", color: "#f472b6", style: "lined", order: 4, createdAt: at },
  ];
}

export function freshData(): AppData {
  return {
    areas: defaultAreas(),
    tasks: [],
    meetings: [],
    classes: [],
    trackItems: [],
    birthdays: [],
    days: [],
    deleted: {},
    quotes: defaultQuotes(),
    goals: [],
    notes: [],
    noteCategories: defaultNoteCategories(),
    reminders: [],
    journal: [],
    habits: defaultHabits(),
    habitLogs: {},
  };
}

export function defaultSettings(): Settings {
  return {
    theme: "dark",
    weekStart: 0,
    quoteMode: "daily",
    showHolidays: true,
    remindersEnabled: true,
    lastBackupAt: undefined,
    onboarded: false,
    version: 1,
  };
}
