import type {
  AppData,
  Birthday,
  ClassSlot,
  DayPage,
  Goal,
  Habit,
  Meeting,
  Quote,
  Settings,
  Task,
} from "./types";
import { hebrewAnniversaries } from "./hebcal";
import {
  addDays,
  addDaysISO,
  fromISO,
  startOfWeek,
  sum,
  timeToMinutes,
  toISO,
  todayISO,
} from "./util";

// ---- tasks -----------------------------------------------------------------
/** Sort: unfinished first, then manual order, priority, time, creation. */
export function sortTasks(a: Task, b: Task): number {
  if (a.done !== b.done) return a.done ? 1 : -1;
  const ao = a.order ?? 1e9;
  const bo = b.order ?? 1e9;
  if (ao !== bo) return ao - bo;
  if (a.priority !== b.priority) return b.priority - a.priority;
  const at = timeToMinutes(a.dueTime) ?? 1e9;
  const bt = timeToMinutes(b.dueTime) ?? 1e9;
  if (at !== bt) return at - bt;
  return b.createdAt - a.createdAt;
}

export function tasksForDate(data: AppData, iso: string): Task[] {
  return data.tasks.filter((t) => t.dueDate === iso).sort(sortTasks);
}

/** Undone tasks whose due date already passed. */
export function overdueTasks(data: AppData): Task[] {
  const today = todayISO();
  return data.tasks
    .filter((t) => !t.done && t.dueDate && t.dueDate < today)
    .sort(sortTasks);
}

/**
 * Weekly missions: anything marked scope="week" that is unfinished or was
 * finished during the current week, plus dated tasks that land inside it.
 */
export function weekTasks(data: AppData, anchor: Date, weekStart: number): Task[] {
  const from = toISO(startOfWeek(anchor, weekStart));
  const to = addDaysISO(from, 6);
  return data.tasks
    .filter((t) => {
      if (t.dueDate) return t.dueDate >= from && t.dueDate <= to;
      return t.scope === "week" && !t.done;
    })
    .sort(sortTasks);
}

export function weeklyBacklog(data: AppData): Task[] {
  return data.tasks.filter((t) => t.scope === "week" && !t.done).sort(sortTasks);
}

// ---- meetings --------------------------------------------------------------
export function meetingsForDate(data: AppData, iso: string): Meeting[] {
  return data.meetings
    .filter((m) => m.date === iso)
    .sort(
      (a, b) => (timeToMinutes(a.startTime) ?? 0) - (timeToMinutes(b.startTime) ?? 0),
    );
}

export function upcomingMeetings(data: AppData, days = 7): Meeting[] {
  const from = todayISO();
  const to = addDaysISO(from, days);
  return data.meetings
    .filter((m) => m.date >= from && m.date <= to)
    .sort((a, b) =>
      a.date === b.date
        ? (timeToMinutes(a.startTime) ?? 0) - (timeToMinutes(b.startTime) ?? 0)
        : a.date.localeCompare(b.date),
    );
}

// ---- ימי הולדת -------------------------------------------------------------
/** 29 בפברואר in an ordinary year is marked on the 28th rather than skipped. */
function birthdayFallsOn(b: Birthday, iso: string): boolean {
  const [y, m, d] = iso.split("-").map(Number);
  if (b.month === m && b.day === d) return true;
  if (b.month === 2 && b.day === 29 && m === 2 && d === 28) {
    const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    return !leap;
  }
  return false;
}

export function birthdaysOn(data: AppData, iso: string): Birthday[] {
  if (!data.birthdays.length) return [];
  return data.birthdays.filter((b) => birthdayFallsOn(b, iso));
}

/** How old they turn on that date — undefined when the year is unknown. */
export function ageOn(b: Birthday, iso: string): number | undefined {
  if (!b.year) return undefined;
  const age = Number(iso.slice(0, 4)) - b.year;
  return age > 0 && age < 130 ? age : undefined;
}

/** The next time this comes round, as an ISO date. */
export function nextBirthday(b: Birthday, from = todayISO()): string {
  const year = Number(from.slice(0, 4));
  const mk = (y: number) =>
    `${y}-${String(b.month).padStart(2, "0")}-${String(b.day).padStart(2, "0")}`;
  const thisYear = mk(year);
  return thisYear >= from ? thisYear : mk(year + 1);
}

/** The birth date as ISO — only when the year is known. */
export function birthISO(b: Birthday): string | undefined {
  if (!b.year) return undefined;
  return `${b.year}-${String(b.month).padStart(2, "0")}-${String(b.day).padStart(2, "0")}`;
}

/** Birthdays whose HEBREW date falls on this day. */
export function hebrewBirthdaysOn(data: AppData, iso: string): Birthday[] {
  const year = Number(iso.slice(0, 4));
  return data.birthdays.filter((b) => {
    const born = b.hebrew ? birthISO(b) : undefined;
    return !!born && hebrewAnniversaries(born, year).includes(iso);
  });
}

/** The next Hebrew birthday on or after `from`, or undefined. */
export function nextHebrewBirthday(b: Birthday, from = todayISO()): string | undefined {
  const born = b.hebrew ? birthISO(b) : undefined;
  if (!born) return undefined;
  const year = Number(from.slice(0, 4));
  for (const y of [year, year + 1]) {
    const hit = hebrewAnniversaries(born, y).find((d) => d >= from);
    if (hit) return hit;
  }
  return undefined;
}

// ---- מערכת שעות ------------------------------------------------------------
/** By day, then by start time — the order the week is read in. */
export function sortedClasses(data: AppData): ClassSlot[] {
  return [...data.classes].sort(
    (a, b) =>
      a.day - b.day || (timeToMinutes(a.start) ?? 0) - (timeToMinutes(b.start) ?? 0),
  );
}

/**
 * Is this date inside the semester? An unset boundary means "no boundary" —
 * someone who never filled in term dates should still see their timetable.
 */
export function inTerm(settings: Settings, iso: string): boolean {
  if (settings.termStart && iso < settings.termStart) return false;
  if (settings.termEnd && iso > settings.termEnd) return false;
  return true;
}

/** The classes that actually fall on a given date. */
export function classesForDate(
  data: AppData,
  settings: Settings,
  iso: string,
): ClassSlot[] {
  if (!data.classes.length || !inTerm(settings, iso)) return [];
  const dow = fromISO(iso).getDay();
  return data.classes
    .filter((c) => c.day === dow)
    .sort((a, b) => (timeToMinutes(a.start) ?? 0) - (timeToMinutes(b.start) ?? 0));
}

// ---- habits ----------------------------------------------------------------
export function habitDueOn(habit: Habit, date: Date): boolean {
  return habit.days.length === 0 || habit.days.includes(date.getDay());
}

export function habitProgress(data: AppData, habit: Habit, iso: string): number {
  return data.habitLogs[habit.id]?.[iso] || 0;
}

export function habitDone(data: AppData, habit: Habit, iso: string): boolean {
  return habitProgress(data, habit, iso) >= (habit.target ?? 1);
}

/** Consecutive completed days ending today (or yesterday, if today is open). */
export function habitStreak(data: AppData, habit: Habit): number {
  let streak = 0;
  let cursor = todayISO();
  // Today not being done yet shouldn't break a live streak.
  if (!habitDone(data, habit, cursor)) cursor = addDaysISO(cursor, -1);
  for (let i = 0; i < 400; i++) {
    const d = fromISO(cursor);
    if (!habitDueOn(habit, d)) {
      cursor = addDaysISO(cursor, -1);
      continue;
    }
    if (!habitDone(data, habit, cursor)) break;
    streak++;
    cursor = addDaysISO(cursor, -1);
  }
  return streak;
}

/** Manual order first, then creation order — used everywhere habits are listed. */
export function sortHabits(a: Habit, b: Habit): number {
  const ao = a.order ?? 1e9;
  const bo = b.order ?? 1e9;
  if (ao !== bo) return ao - bo;
  return a.createdAt - b.createdAt;
}

export function activeHabits(data: AppData): Habit[] {
  return data.habits.filter((h) => !h.archived).sort(sortHabits);
}

/**
 * Has this been ticked at all in the last `days` days?
 *
 * What the הרגלים list surfaces: a habit you have not touched in two weeks is
 * not part of your day right now, and burying today's five under a list of
 * twenty is how the screen stops being useful. Anything created inside the
 * window counts too, so a habit you just added does not hide before its first
 * tick. Nothing is deleted — the rest sit one tap away behind a bar.
 */
export function habitActiveSince(data: AppData, habit: Habit, days: number): boolean {
  const from = addDaysISO(todayISO(), -days);
  if (habit.createdAt >= fromISO(from).getTime()) return true;
  const logs = data.habitLogs[habit.id] || {};
  for (const [iso, v] of Object.entries(logs)) {
    if (v > 0 && iso >= from) return true;
  }
  return false;
}

export function habitsDueToday(data: AppData): Habit[] {
  const now = new Date();
  return activeHabits(data).filter((h) => habitDueOn(h, now));
}

/** Longest run of completed due-days this habit ever had. */
export function habitBestStreak(data: AppData, habit: Habit): number {
  const logs = data.habitLogs[habit.id] || {};
  const dates = Object.keys(logs).sort();
  if (!dates.length) return 0;
  const target = habit.target ?? 1;
  const end = todayISO();
  let cursor = dates[0];
  let best = 0;
  let run = 0;
  // Walk day by day so skipped (non-scheduled) days don't break the run.
  for (let guard = 0; cursor <= end && guard < 3000; guard++) {
    if (habitDueOn(habit, fromISO(cursor))) {
      if ((logs[cursor] || 0) >= target) {
        run++;
        if (run > best) best = run;
      } else {
        run = 0;
      }
    }
    cursor = addDaysISO(cursor, 1);
  }
  return best;
}

/** How many days this habit was completed, ever. */
export function habitCompletions(data: AppData, habit: Habit): number {
  const logs = data.habitLogs[habit.id] || {};
  const target = habit.target ?? 1;
  return Object.values(logs).filter((v) => v >= target).length;
}

// ---- gamification ----------------------------------------------------------
/**
 * "special" is not a difficulty but רשימת הפעולות — one-off actions the user
 * writes themselves — so its number is only the starting suggestion; each
 * action carries its own `xp`.
 */
export const TIER_XP: Record<Habit["tier"], number> = {
  basic: 10,
  special: 30,
};

export const TIER_LABEL: Record<Habit["tier"], string> = {
  basic: "בסיסי",
  special: "רשימת הפעולות",
};

export const TIER_EMOJI: Record<Habit["tier"], string> = {
  basic: "🌱",
  special: "⭐",
};

/** What one completion is worth: the action's own value, else its tier's. */
export function habitValue(habit: Habit): number {
  const own = habit.xp;
  if (typeof own === "number" && own > 0) return Math.round(own);
  return TIER_XP[habit.tier] ?? 10;
}

/**
 * Points for one day of one habit. A habit with a target pays out in
 * proportion to the bar — half the water is half the points — so partial
 * effort is still worth something and the bar itself becomes the reward.
 */
export function habitDayXp(habit: Habit, value: number): number {
  const target = Math.max(1, habit.target ?? 1);
  const ratio = Math.max(0, Math.min(1, value / target));
  return Math.round(habitValue(habit) * ratio);
}

/** Points a single habit has earned across every day it was logged. */
export function habitXp(data: AppData, habit: Habit): number {
  const logs = data.habitLogs[habit.id] || {};
  return sum(Object.values(logs).map((v) => habitDayXp(habit, v)));
}

export function totalXp(data: AppData): number {
  return sum(data.habits.map((h) => habitXp(data, h)));
}

export interface LevelInfo {
  level: number;
  into: number; // xp earned inside the current level
  need: number; // xp the current level costs
  progress: number; // 0..1
}

/** Each level costs a bit more than the last, so early wins come fast. */
export function levelInfo(xp: number): LevelInfo {
  let level = 1;
  let acc = 0;
  let need = 150;
  while (xp >= acc + need && level < 999) {
    acc += need;
    level++;
    need = 150 + (level - 1) * 50;
  }
  return { level, into: xp - acc, need, progress: need ? (xp - acc) / need : 0 };
}

/** Days on which every scheduled habit was completed. */
export function perfectDays(data: AppData): number {
  const habits = activeHabits(data);
  if (!habits.length) return 0;
  const dates = new Set<string>();
  for (const logs of Object.values(data.habitLogs)) {
    for (const d of Object.keys(logs)) dates.add(d);
  }
  let count = 0;
  for (const iso of dates) {
    const due = habits.filter((h) => habitDueOn(h, fromISO(iso)));
    if (due.length && due.every((h) => habitDone(data, h, iso))) count++;
  }
  return count;
}

/**
 * Habits ticked vs. expected across one week.
 *
 * `offset` counts weeks back from this one. `tier` narrows it to one kind of
 * habit (the rings on הרגלים count only the basic ones). `wholeWeek` counts
 * the days still ahead as due too — that is "how much of this week's habits
 * are done", which fills up as the week goes on, instead of "how well have I
 * done so far".
 */
export function habitWeekStats(
  data: AppData,
  weekStart: number,
  opts: { offset?: number; tier?: Habit["tier"]; wholeWeek?: boolean; habits?: Habit[] } = {},
): { done: number; due: number; pct: number } {
  const today = todayISO();
  const start = addDays(startOfWeek(new Date(), weekStart), (opts.offset ?? 0) * 7);
  const habits =
    opts.habits ??
    activeHabits(data).filter((h) => (opts.tier ? h.tier === opts.tier : h.tier !== "special"));
  let due = 0;
  let done = 0;
  for (let i = 0; i < 7; i++) {
    const d = addDays(start, i);
    const iso = toISO(d);
    if (!opts.wholeWeek && iso > today) break;
    for (const h of habits) {
      if (!habitDueOn(h, d)) continue;
      due++;
      if (habitDone(data, h, iso)) done++;
    }
  }
  return { done, due, pct: due ? done / due : 0 };
}

/** Of the habits due on one day, the share that got done — for the heat map. */
export function habitDayRate(data: AppData, iso: string): number | null {
  const d = fromISO(iso);
  const due = activeHabits(data).filter((h) => h.tier !== "special" && habitDueOn(h, d));
  if (!due.length) return null;
  return due.filter((h) => habitDone(data, h, iso)).length / due.length;
}

/** Share of the last `days` due-days this habit was done on. */
export function habitRate(data: AppData, habit: Habit, days = 30): number {
  const today = todayISO();
  let due = 0;
  let done = 0;
  for (let i = 0; i < days; i++) {
    const iso = addDaysISO(today, -i);
    if (!habitDueOn(habit, fromISO(iso))) continue;
    due++;
    if (habitDone(data, habit, iso)) done++;
  }
  return due ? done / due : 0;
}

/** Completed vs. expected for the current week (up to today). */
export function weeklyConsistency(
  data: AppData,
  weekStart: number,
): { done: number; expected: number; pct: number } {
  const from = toISO(startOfWeek(new Date(), weekStart));
  const today = todayISO();
  const habits = activeHabits(data);
  let done = 0;
  let expected = 0;
  for (let i = 0; i < 7; i++) {
    const iso = addDaysISO(from, i);
    if (iso > today) break;
    for (const h of habits) {
      if (!habitDueOn(h, fromISO(iso))) continue;
      expected++;
      if (habitDone(data, h, iso)) done++;
    }
  }
  return { done, expected, pct: expected ? done / expected : 0 };
}

export interface Badge {
  id: string;
  emoji: string;
  title: string;
  hint: string;
  earned: boolean;
}

/** All derived from the logs — nothing extra to persist, nothing to lose. */
export function badges(data: AppData): Badge[] {
  const habits = activeHabits(data);
  const completions = sum(habits.map((h) => habitCompletions(data, h)));
  const best = Math.max(0, ...habits.map((h) => habitBestStreak(data, h)));
  const level = levelInfo(totalXp(data)).level;
  const perfect = perfectDays(data);
  return [
    { id: "first", emoji: "🌱", title: "הצעד הראשון", hint: "סימון ראשון", earned: completions >= 1 },
    { id: "week", emoji: "🔥", title: "שבוע ברצף", hint: "רצף של 7 ימים", earned: best >= 7 },
    { id: "month", emoji: "💎", title: "חודש ברצף", hint: "רצף של 30 ימים", earned: best >= 30 },
    { id: "perfect", emoji: "⭐", title: "יום מושלם", hint: "כל ההרגלים ביום אחד", earned: perfect >= 1 },
    { id: "perfect7", emoji: "🏅", title: "7 ימים מושלמים", hint: "7 ימים שכולם הושלמו", earned: perfect >= 7 },
    { id: "hundred", emoji: "🏆", title: "100 סימונים", hint: "100 הרגלים שהושלמו", earned: completions >= 100 },
    { id: "level5", emoji: "🚀", title: "רמה 5", hint: "להגיע לרמה 5", earned: level >= 5 },
  ];
}

/** Streak lengths worth celebrating with a takeover toast. */
export const STREAK_MILESTONES = [3, 7, 14, 21, 30, 50, 75, 100, 150, 365];

export function milestoneFor(streak: number): number | null {
  return STREAK_MILESTONES.includes(streak) ? streak : null;
}

/**
 * Identity per level — the point is not collecting points, it is becoming
 * the kind of person the title describes.
 */
const LEVEL_TITLES = [
  "מתחיל הדרך",
  "צובר תאוצה",
  "מתמיד",
  "בונה הרגלים",
  "ממוקד מטרה",
  "לא ניתן לעצירה",
  "מכונת התמדה",
  "מנהיג של עצמו",
  "גרסה טובה יותר",
  "אגדה בתנועה",
];

export function levelTitle(level: number): string {
  return LEVEL_TITLES[Math.min(LEVEL_TITLES.length - 1, Math.max(0, level - 1))];
}

/** Every habit scheduled for today is finished. */
function isPerfectToday(data: AppData): boolean {
  const iso = todayISO();
  const due = habitsDueToday(data);
  return due.length > 0 && due.every((h) => habitDone(data, h, iso));
}

/**
 * The one celebration message for a habit tick, picked by importance:
 * level-up > perfect day > streak milestone > points earned. Shared by every
 * screen that can tick a habit so the rewards always feel consistent.
 * Returns null when nothing was gained (undoing a tick, dragging a bar down).
 */
export function habitTickMessage(
  before: AppData,
  after: AppData,
  habit: Habit,
): { msg: string; emoji: string } | null {
  const xpBefore = totalXp(before);
  const xpAfter = totalXp(after);
  const gain = xpAfter - xpBefore;
  if (gain <= 0) return null;

  const lvBefore = levelInfo(xpBefore).level;
  const lvAfter = levelInfo(xpAfter).level;
  if (lvAfter > lvBefore)
    return { msg: `עלית לרמה ${lvAfter} — ${levelTitle(lvAfter)} 🚀`, emoji: "" };
  // Only celebrate the perfect day on the tick that actually completed it.
  if (!isPerfectToday(before) && isPerfectToday(after))
    return { msg: "יום מושלם — כל ההרגלים הושלמו ⭐", emoji: "" };
  const today = todayISO();
  if (!habitDone(before, habit, today) && habitDone(after, habit, today)) {
    const ms = milestoneFor(habitStreak(after, habit));
    if (ms) return { msg: `${ms} ימים ברצף ב"${habit.title}" 🔥`, emoji: "" };
  }
  return { msg: `+${gain} נק׳`, emoji: habit.icon };
}

// ---- quotes ----------------------------------------------------------------
/** Category tone: מוסר is green, השראה is blue; anything else keeps the default. */
export function quoteTone(q: Quote): "musar" | "inspire" | null {
  if (q.tags.includes("מוסר")) return "musar";
  if (q.tags.includes("השראה")) return "inspire";
  return null;
}

// ---- יומן ------------------------------------------------------------------
/** Consecutive days (ending today or yesterday) with at least one entry. */
/** A day page counts as written once anything is on it. */
export function dayHasContent(p: DayPage): boolean {
  return !!p.mood || p.answers.some((a) => a.text.trim()) || !!p.note?.trim();
}

/** Every date something was written on: a day page, or a moment. */
export function writtenDates(data: AppData): Set<string> {
  const out = new Set(data.journal.map((e) => e.date));
  for (const p of data.days) if (dayHasContent(p)) out.add(p.date);
  return out;
}

export function journalStreak(data: AppData): number {
  const days = writtenDates(data);
  if (!days.size) return 0;
  let cursor = todayISO();
  if (!days.has(cursor)) cursor = addDaysISO(cursor, -1);
  let streak = 0;
  for (let i = 0; i < 400 && days.has(cursor); i++) {
    streak++;
    cursor = addDaysISO(cursor, -1);
  }
  return streak;
}


// ---- goals -----------------------------------------------------------------
/** 0..1 progress for any metric type. */
export function goalProgress(goal: Goal): number {
  if (goal.status === "done") return 1;
  if (goal.metric === "milestones") {
    if (!goal.milestones.length) return 0;
    return goal.milestones.filter((m) => m.done).length / goal.milestones.length;
  }
  if (goal.metric === "percent") return Math.min(1, (goal.current || 0) / 100);
  const target = goal.target || 0;
  if (target <= 0) return 0;
  return Math.min(1, (goal.current || 0) / target);
}

/** Aspirations of one horizon, most pressing first. */
export function goalsByHorizon(data: AppData, horizon: Goal["horizon"]): Goal[] {
  return data.goals.filter((g) => g.horizon === horizon).sort(byGoalUrgency);
}

function byGoalUrgency(a: Goal, b: Goal): number {
  const rank = { active: 0, paused: 1, done: 2 } as const;
  if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
  // A hand-picked order wins over every heuristic — that is the point of
  // dragging one to the top.
  const ao = a.order ?? Infinity;
  const bo = b.order ?? Infinity;
  if (ao !== bo) return ao - bo;
  if (a.priority !== b.priority) return b.priority - a.priority;
  if (a.targetDate && b.targetDate) return a.targetDate.localeCompare(b.targetDate);
  if (a.targetDate) return -1;
  if (b.targetDate) return 1;
  return b.createdAt - a.createdAt;
}

export function activeGoals(data: AppData): Goal[] {
  return data.goals
    .filter((g) => g.status === "active")
    .sort((a, b) => {
      if (a.priority !== b.priority) return b.priority - a.priority;
      if (a.targetDate && b.targetDate) return a.targetDate.localeCompare(b.targetDate);
      if (a.targetDate) return -1;
      if (b.targetDate) return 1;
      return b.createdAt - a.createdAt;
    });
}

// ---- today snapshot --------------------------------------------------------
export interface DayFocus {
  tasksDone: number;
  tasksTotal: number;
  habitsDone: number;
  habitsTotal: number;
  /** 0..1 across tasks + habits together. */
  progress: number;
}

export function dayFocus(data: AppData): DayFocus {
  const iso = todayISO();
  const tasks = tasksForDate(data, iso);
  const habits = habitsDueToday(data);
  const tasksDone = tasks.filter((t) => t.done).length;
  const habitsDone = habits.filter((h) => habitDone(data, h, iso)).length;
  const total = tasks.length + habits.length;
  return {
    tasksDone,
    tasksTotal: tasks.length,
    habitsDone,
    habitsTotal: habits.length,
    progress: total ? (tasksDone + habitsDone) / total : 0,
  };
}

// ---- areas -----------------------------------------------------------------
export function areaById(data: AppData, id?: string) {
  return id ? data.areas.find((a) => a.id === id) : undefined;
}

export function sortedAreas(data: AppData) {
  return [...data.areas].sort((a, b) => a.order - b.order);
}

/** Open task count per area — the badge on the areas grid. */
export function openTasksByArea(data: AppData): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of data.tasks) {
    if (t.done || !t.areaId) continue;
    out[t.areaId] = (out[t.areaId] || 0) + 1;
  }
  return out;
}
