// ---------------------------------------------------------------------------
// פוקוס — data model. Everything lives on the device (localStorage), so these
// types double as the on-disk format. Add fields optionally and load
// defensively (see store.ts) so old backups keep working.
// ---------------------------------------------------------------------------

/** 3 = גבוהה, 2 = בינונית, 1 = נמוכה. Numeric so it sorts naturally. */
export type Priority = 1 | 2 | 3;

export type ReminderOffset =
  | "none"
  | "at"
  | "10m"
  | "30m"
  | "1h"
  | "3h"
  | "1d";

export type Repeat = "none" | "daily" | "weekly" | "monthly";

/** A daily mission vs. something to land anywhere this week. */
export type TaskScope = "day" | "week";

export interface Subtask {
  id: string;
  title: string;
  done: boolean;
}

/**
 * Where an open task stands — for the task coach (סוכן). Missing = "todo".
 * Done is still `done`; a stage only describes an open task.
 */
export type TaskStage = "idea" | "todo" | "doing";

export const STAGE_LABEL: Record<TaskStage, string> = {
  idea: "שוקל",
  todo: "לעשות",
  doing: "בתהליך",
};

export const STAGE_EMOJI: Record<TaskStage, string> = {
  idea: "💭",
  todo: "📌",
  doing: "🔄",
};

export interface Task {
  id: string;
  title: string;
  notes?: string;
  areaId?: string;
  goalId?: string;
  dueDate?: string; // YYYY-MM-DD
  dueTime?: string; // HH:MM
  scope: TaskScope;
  priority: Priority;
  estMinutes?: number;
  subtasks?: Subtask[];
  reminder: ReminderOffset;
  repeat: Repeat;
  done: boolean;
  completedAt?: number;
  createdAt: number;
  order?: number;
  /** Set on a task made from an academic-calendar item (its uid). */
  academicUid?: string;
  /** שוקל / לעשות / בתהליך. Missing = לעשות. */
  stage?: TaskStage;
}

/** Most things in the לו״ז are just blocks of time; a פגישה is the exception. */
export type EntryKind = "event" | "meeting";

export interface Meeting {
  id: string;
  title: string;
  kind: EntryKind;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  endTime?: string; // HH:MM
  location?: string;
  people?: string;
  notes?: string;
  areaId?: string;
  reminder: ReminderOffset;
  createdAt: number;
}

export interface Quote {
  id: string;
  text: string;
  author?: string;
  source?: string;
  tags: string[];
  favorite: boolean;
  createdAt: number;
}

export interface Milestone {
  id: string;
  title: string;
  done: boolean;
  doneAt?: number;
  /** The mission this milestone was turned into — ticking one ticks the other. */
  taskId?: string;
}

export type GoalStatus = "active" | "done" | "paused";

/** How a goal measures progress. */
export type GoalMetric = "milestones" | "percent" | "number";

/** שאיפות split by horizon: something for the coming weeks vs. for the years. */
export type GoalHorizon = "short" | "long";

/** A שאיפה — the app's single "what I'm aiming at" object. */
export interface Goal {
  id: string;
  title: string;
  why?: string; // the motivation — shown big, it is the point of a goal
  /** התוכנית — free text: how exactly this is going to happen. */
  plan?: string;
  planUpdatedAt?: number;
  horizon: GoalHorizon;
  areaId?: string;
  priority: Priority;
  status: GoalStatus;
  targetDate?: string; // YYYY-MM-DD
  metric: GoalMetric;
  current?: number; // for percent / number
  target?: number; // for number
  unit?: string; // "ק״ג", "₪", "ספרים"...
  milestones: Milestone[];
  /** A short-term goal can serve a שאיפה (a long-horizon goal): its id. */
  aspirationId?: string;
  /** Manual position on the wall — drag to say what matters most right now. */
  order?: number;
  createdAt: number;
  completedAt?: number;
}

/** בסיסי = a habit; "special" = רשימת הפעולות, the one-offs you price yourself. */
export type HabitTier = "basic" | "special";

export interface Habit {
  id: string;
  title: string;
  icon: string; // emoji
  color: string;
  tier: HabitTier;
  areaId?: string;
  /** Weekdays it is expected on (0=Sunday). Empty = every day. */
  days: number[];
  /** Optional daily target, e.g. 8 (כוסות מים). Undefined = simple tick. */
  target?: number;
  unit?: string;
  /**
   * Points this is worth, overriding the tier's default. רשימת הפעולות (tier
   * "special") sets it — an action is worth whatever the user says it is — and
   * a habit that was once מתקדם keeps its old 20 through it.
   */
  xp?: number;
  /** Manual position inside its tier (drag to reorder on the home screen). */
  order?: number;
  /**
   * In the weekly progress card? true / false = your pick; unset = automatic
   * (shown when it was ticked or created in the last two weeks).
   */
  weekly?: boolean;
  createdAt: number;
  archived?: boolean;
}

/** habitId -> "YYYY-MM-DD" -> count done that day. */
export type HabitLogs = Record<string, Record<string, number>>;

/**
 * What an area IS, now that the bespoke per-area screens are gone: מטרות links
 * to the wall, everything else is an ordinary life area.
 */
export type AreaKind = "goals" | "custom";

export interface Area {
  id: string;
  name: string;
  icon: string; // emoji
  color: string; // hex
  /**
   * Optional CSS gradient. An area with one paints itself in full colour
   * wherever a flat area would only tint.
   */
  gradient?: string;
  kind: AreaKind;
  note?: string;
  /** התוכנית שלי — a free-text plan for what the user wants to do in this area. */
  plan?: string;
  planUpdatedAt?: number;
  order: number;
}

// ---- רעיונות ----------------------------------------------------------------
/**
 * Where an idea is in its life — the CODE flow (Capture → Organize → Distill →
 * Express). Captured ideas land in the inbox unsorted; sorting is a separate,
 * later step, and it sorts by what you will DO with the idea, not by subject.
 */
export type IdeaStatus = "inbox" | "keep" | "done" | "archived";

/** A רעיון is something to do or make; a מחשבה is something to think about. */
export type NoteKind = "idea" | "thought";

/** The paper a category's notes are written on. */
export type NoteStyle = "plain" | "lined" | "grid" | "dots";

/** A folder of notes, Samsung-Notes style: its own name, icon, colour and paper. */
export interface NoteCategory {
  id: string;
  name: string;
  emoji: string;
  /** A line icon (key in Notes.tsx CAT_ICONS); falls back to the emoji. */
  icon?: string;
  color: string;
  style: NoteStyle;
  order?: number;
  createdAt: number;
  updatedAt?: number;
}

export interface Note {
  id: string;
  /** Missing on notes from before categories — ideas go to רעיונות, thoughts to מחשבות. */
  categoryId?: string;
  /** Missing on notes saved before the choice existed — those are ideas. */
  kind?: NoteKind;
  title?: string;
  body: string;
  tags: string[];
  pinned?: boolean;
  areaId?: string;
  color?: string;
  /** Missing on ideas saved before the inbox existed — those count as "keep". */
  status?: IdeaStatus;
  /** The one line worth keeping — what is left after distilling the idea. */
  essence?: string;
  createdAt: number;
  updatedAt: number;
}

// ---- דף היום (the daily page of the journal) --------------------------------
/** 1 = קשה … 5 = מעולה. One tap, so it gets logged on the bad days too. */
export type Mood = 1 | 2 | 3 | 4 | 5;

/** One answered prompt. The question is stored with it: the prompts rotate. */
export interface DayAnswer {
  slot: string;
  prompt: string;
  text: string;
}

/**
 * The journal's unit is the day. One page per date, holding the mood check-in,
 * the answers to that day's prompts and anything written freely. Its id is
 * derived from the date, so two devices that both wrote on the same day merge
 * into one page instead of two.
 */
export interface DayPage {
  id: string; // "day-YYYY-MM-DD"
  date: string; // YYYY-MM-DD
  mood?: Mood;
  answers: DayAnswer[];
  note?: string;
  createdAt: number;
  updatedAt: number;
}

// ---- תזכורות (standalone: not attached to a task or an event) --------------
export type ReminderRepeat = "none" | "daily" | "weekly" | "monthly";

/**
 * A reminder that exists for its own sake — take the pills at 20:00, call home
 * on Fridays. Tasks and meetings carry a `reminder` OFFSET; this is the thing
 * itself, with its own time and its own repeat.
 */
export interface Reminder {
  id: string;
  title: string;
  note?: string;
  /** First (or only) occurrence. */
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  repeat: ReminderRepeat;
  /** Weekly only: which weekdays. Empty falls back to the date's own weekday. */
  days?: number[];
  areaId?: string;
  enabled: boolean;
  createdAt: number;
}

// ---- ימי הולדת -------------------------------------------------------------
/**
 * A birthday repeats every year and has no time, so it is not a Meeting: it is
 * a day in the calendar with a name on it. The year is optional — with one, the
 * age is shown alongside.
 */
export interface Birthday {
  id: string;
  name: string;
  /** 1-12. */
  month: number;
  day: number;
  /** Year of birth, when known — only used to show an age. */
  year?: number;
  /** "אמא", "אח", "חבר מהצבא"… free text. */
  relation?: string;
  areaId?: string;
  /** Send a notification on the morning of. */
  remind: boolean;
  /** Also remind this many days before — 1 (a day before), 7 (a week before). */
  remindBefore?: number[];
  /** Also mark the Hebrew-calendar birthday. Needs the year. */
  hebrew?: boolean;
  /** Gift ideas, and anything else worth remembering about the day. */
  notes?: string;
  createdAt: number;
}

// ---- מעקב (the short follow-up list on the home screen) --------------------
/**
 * A thing to keep an eye on. Deliberately NOT a Task: it has no date, no
 * reminder and no folder — it is the running list under מעקב ותזכורות, ordered
 * by how much it matters, ticked off when it is handled.
 */
export interface TrackItem {
  id: string;
  title: string;
  priority: Priority;
  areaId?: string;
  /** Manual position inside its priority band (drag to reorder). */
  order?: number;
  done: boolean;
  completedAt?: number;
  createdAt: number;
}

// ---- מערכת שעות (the academic week: the same grid, every week) -------------
export type ClassKind = "lecture" | "exercise" | "lab" | "meeting" | "other";

/**
 * One weekly class. Unlike a Meeting it has no date — it is a slot in the week
 * that repeats for as long as the semester runs (Settings.termStart/termEnd),
 * which is exactly how a student thinks about מערכת שעות.
 */
export interface ClassSlot {
  id: string;
  title: string;
  kind: ClassKind;
  /** 0 = ראשון. */
  day: number;
  start: string; // HH:MM
  end: string; // HH:MM
  location?: string;
  teacher?: string;
  /** Overrides the topic colour — courses are easier to tell apart by colour. */
  color?: string;
  areaId?: string;
  createdAt: number;
}

// ---- יומן (what actually happened) -----------------------------------------
export type JournalKind =
  | "book"
  | "family"
  | "friends"
  | "experience"
  | "achievement"
  | "trip"
  | "insight"
  | "other";

export interface JournalEntry {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  body?: string;
  kind: JournalKind;
  /** 1–5 — how good it was. Optional. */
  rating?: number;
  tags: string[];
  areaId?: string;
  createdAt: number;
}

// ---- settings & root -------------------------------------------------------
export type ThemeMode = "dark" | "light" | "system";

export interface Settings {
  theme: ThemeMode;
  /** Day the week starts on. 0 = Sunday (Israel). */
  weekStart: number;
  /** Show the daily quote as a fixed "quote of the day" vs. random each open. */
  quoteMode: "daily" | "random";
  /**
   * Reminders can be switched off inside the app without touching the browser
   * permission — granting it once should not be a one-way door.
   */
  remindersEnabled: boolean;
  /** When a backup was last exported or shared — drives the weekly nudge. */
  lastBackupAt?: number;
  /** Show the Jewish holidays in לו״ז. On unless turned off. */
  showHolidays?: boolean;
  /** Keep the מערכת שעות classes out of the day and week views. */
  hideClasses?: boolean;
  /** The semester the מערכת שעות is valid for. Outside it, classes stay off the
      calendar instead of repeating into the summer. */
  /** "סמסטר א׳" — the heading above the grid. */
  termName?: string;
  termStart?: string; // YYYY-MM-DD
  termEnd?: string; // YYYY-MM-DD
  onboarded: boolean;
  version: number;
}

export interface AppData {
  areas: Area[];
  tasks: Task[];
  meetings: Meeting[];
  classes: ClassSlot[];
  trackItems: TrackItem[];
  birthdays: Birthday[];
  days: DayPage[];
  /**
   * id -> when it was deleted. Sync needs to know about deletions, or the other
   * device's copy would bring a deleted item straight back. Pruned after a while.
   */
  deleted?: Record<string, number>;
  quotes: Quote[];
  goals: Goal[];
  notes: Note[];
  noteCategories: NoteCategory[];
  reminders: Reminder[];
  journal: JournalEntry[];
  habits: Habit[];
  habitLogs: HabitLogs;
}
