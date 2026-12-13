import { useSyncExternalStore } from "react";
import type {
  AppData,
  Area,
  Birthday,
  ClassSlot,
  DayPage,
  IdeaStatus,
  Mood,
  Goal,
  Habit,
  JournalEntry,
  Meeting,
  Milestone,
  NoteCategory,
  Note,
  Quote,
  Reminder,
  Settings,
  Task,
  TrackItem,
} from "./types";
import { freshData, defaultSettings, defaultNoteCategories, RETIRED_INITIATIVE_ID } from "./seed";
import { addDaysISO, daysUntil, toISO, fromISO, todayISO, uid } from "./util";

const DATA_KEY = "maslul.data.v1";
const SETTINGS_KEY = "maslul.settings.v1";
/** One-time keepsake of the data the removed per-area screens owned. */
const LEGACY_KEY = "maslul.legacy.v1";

interface State {
  data: AppData;
  settings: Settings;
}

// ---- list helpers ----------------------------------------------------------
function patchIn<T extends { id: string }>(
  list: T[],
  id: string,
  patch: Partial<T>,
): T[] {
  return list.map((x) => (x.id === id ? { ...x, ...patch } : x));
}

function without<T extends { id: string }>(list: T[], id: string): T[] {
  return list.filter((x) => x.id !== id);
}

// ---- persistence -----------------------------------------------------------
function arr<T>(v: unknown, fallback: T[] = []): T[] {
  return Array.isArray(v) ? (v as T[]) : fallback;
}

/**
 * Habits saved before tiers existed have no `tier` — put them in "basic" so
 * they still show up in the grouped view instead of vanishing. The same goes
 * for מתקדם, which is gone: those keep the 20 points they were worth, or the
 * history would shrink and the level drop.
 */
function migrateHabits(v: unknown, fallback: Habit[]): Habit[] {
  if (!Array.isArray(v)) return fallback;
  return (v as Habit[]).map((h, i) => {
    const saved: string | undefined = h?.tier;
    const tiered =
      saved === "advanced"
        ? { ...h, tier: "basic" as const, xp: h.xp ?? 20 }
        : saved === "basic" || saved === "special"
          ? h
          : { ...h, tier: "basic" as const };
    // Habits saved before manual ordering: keep the order they are stored in.
    return typeof tiered.order === "number" ? tiered : { ...tiered, order: i };
  });
}

/**
 * Entries saved before לו״ז split into אירועים and פגישות were all created
 * through the "פגישה" flow, so that is what they stay.
 */
function migrateMeetings(v: unknown): Meeting[] {
  if (!Array.isArray(v)) return [];
  return (v as Meeting[]).map((m) =>
    m && (m.kind === "event" || m.kind === "meeting") ? m : { ...m, kind: "meeting" as const },
  );
}

/**
 * Goals became שאיפות: anything saved before horizons existed is classified by
 * its target date — more than ~6 months out is a long-term aspiration.
 */
function migrateGoals(v: unknown): Goal[] {
  if (!Array.isArray(v)) return [];
  return (v as Goal[]).map((g) => {
    if (g && (g.horizon === "short" || g.horizon === "long")) return g;
    const far = g?.targetDate ? daysUntil(g.targetDate) > 180 : false;
    return { ...g, horizon: far ? ("long" as const) : ("short" as const) };
  });
}

/**
 * Areas saved by earlier versions can carry kinds that no longer exist — the
 * four bespoke ones, and יוזמה, which the user merged away in v30. All of them
 * become ordinary areas so they still open.
 */
function migrateAreas(v: unknown, fallback: Area[]): Area[] {
  if (!Array.isArray(v)) return fallback;
  return (v as Area[]).map((a) =>
    a && a.kind !== "goals" && a.kind !== "custom" ? { ...a, kind: "custom" as const } : a,
  );
}

/**
 * The seeded יוזמה area is gone — the user merged it into a topic of their own.
 * Remove it on load, and re-file whatever still points at it: into פיתוח אישי
 * if such an area exists (that is the merge they described), otherwise leave
 * those items without a topic, exactly as deleting an area by hand would.
 *
 * The one case left alone is a RENAMED area: if the seeded id no longer carries
 * the name יוזמה, it is now somebody's own category and not ours to delete.
 */
let prunedInitiative = false;

function pruneInitiative(d: AppData): AppData {
  const area = d.areas.find(
    (a) => a.id === RETIRED_INITIATIVE_ID && a.name === "יוזמה",
  );
  if (!area) return d;

  const heir = d.areas.find((a) => a.id !== area.id && a.name.trim() === "פיתוח אישי");
  const next = heir?.id;
  const move = <T extends { areaId?: string }>(list: T[]): T[] =>
    list.map((x) => (x.areaId === area.id ? { ...x, areaId: next } : x));

  prunedInitiative = true;
  return {
    ...d,
    areas: d.areas.filter((a) => a.id !== area.id),
    tasks: move(d.tasks),
    goals: move(d.goals),
    habits: move(d.habits),
    notes: move(d.notes),
    journal: move(d.journal),
    meetings: move(d.meetings),
    classes: move(d.classes),
    reminders: move(d.reminders),
    trackItems: move(d.trackItems),
    birthdays: move(d.birthdays),
  };
}

/** The prune only lives in memory until something writes; write it now. */
function flushPrune() {
  if (!prunedInitiative) return;
  prunedInitiative = false;
  persistData();
}

/** Load defensively: any missing/corrupt collection falls back to a default. */
/** Collections that belonged to the removed per-area screens. */
const RETIRED_KEYS = [
  "workouts",
  "bodyLogs",
  "courses",
  "studyItems",
  "studySessions",
  "projects",
  "workSessions",
  "holdings",
  "contributions",
  "watchlist",
] as const;

/**
 * The כושר / לימודים / עבודה / השקעות screens were removed, and with them the
 * fields they wrote to. Anything already logged there would simply vanish on
 * the next save, so it is copied once into its own key — not read by the app,
 * but recoverable by hand instead of destroyed by an upgrade.
 */
function stashRetired(parsed: Record<string, unknown>) {
  try {
    if (localStorage.getItem(LEGACY_KEY)) return;
    const keep: Record<string, unknown> = {};
    for (const k of RETIRED_KEYS) {
      const v = parsed[k];
      if (Array.isArray(v) && v.length) keep[k] = v;
    }
    if (Object.keys(keep).length) {
      localStorage.setItem(
        LEGACY_KEY,
        JSON.stringify({ savedAt: Date.now(), data: keep }),
      );
    }
  } catch {
    /* storage full or unavailable — nothing we can do about it here */
  }
}

/** Where a note from before categories belongs: thoughts to מחשבות, the rest to רעיונות. */
export function legacyCategory(n: Note): string {
  return n.kind === "thought" ? "cat-thoughts" : "cat-ideas";
}

function loadData(): AppData {
  const base = freshData();
  try {
    const raw = localStorage.getItem(DATA_KEY);
    if (!raw) return base;
    const p = JSON.parse(raw) as Partial<AppData>;
    stashRetired(p as unknown as Record<string, unknown>);
    return pruneInitiative({
      // An empty areas array is a legitimate user choice; only a missing one seeds.
      areas: migrateAreas(p.areas, base.areas),
      tasks: arr<Task>(p.tasks),
      meetings: migrateMeetings(p.meetings),
      classes: arr<ClassSlot>(p.classes),
      trackItems: arr<TrackItem>(p.trackItems),
      birthdays: arr<Birthday>(p.birthdays),
      days: arr<DayPage>(p.days),
      deleted: p.deleted && typeof p.deleted === "object" ? p.deleted : {},
      quotes: Array.isArray(p.quotes) ? (p.quotes as Quote[]) : base.quotes,
      goals: migrateGoals(p.goals),
      notes: arr<Note>(p.notes),
      // Missing on data from before categories: start with the defaults.
      noteCategories: Array.isArray(p.noteCategories)
        ? (p.noteCategories as NoteCategory[])
        : defaultNoteCategories(),
      reminders: arr<Reminder>(p.reminders),
      journal: arr<JournalEntry>(p.journal),
      habits: migrateHabits(p.habits, base.habits),
      habitLogs:
        p.habitLogs && typeof p.habitLogs === "object" ? p.habitLogs : {},
    });
  } catch {
    return base;
  }
}

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaultSettings();
    return validSettings(JSON.parse(raw) as Partial<Settings>);
  } catch {
    return defaultSettings();
  }
}

function validSettings(p: Partial<Settings>): Settings {
  const base = defaultSettings();
  try {
    return {
      theme:
        p.theme === "light" || p.theme === "dark" || p.theme === "system"
          ? p.theme
          : base.theme,
      // The week starts on Sunday, full stop — the setting lost its control.
      weekStart: 0,
      quoteMode: p.quoteMode === "random" ? "random" : "daily",
      // Absent in settings saved before the switch existed — those users had
      // reminders on, so the default has to be on.
      remindersEnabled: p.remindersEnabled !== false,
      lastBackupAt: typeof p.lastBackupAt === "number" ? p.lastBackupAt : undefined,
      showHolidays: p.showHolidays !== false,
      hideClasses: p.hideClasses === true,
      termName: typeof p.termName === "string" ? p.termName : undefined,
      termStart: typeof p.termStart === "string" ? p.termStart : undefined,
      termEnd: typeof p.termEnd === "string" ? p.termEnd : undefined,
      onboarded: !!p.onboarded,
      version: 1,
    };
  } catch {
    return base;
  }
}

let state: State = { data: loadData(), settings: loadSettings() };
flushPrune();

const listeners = new Set<() => void>();
function emit() {
  for (const l of listeners) l();
}

function persistData() {
  try {
    localStorage.setItem(DATA_KEY, JSON.stringify(state.data));
  } catch (e) {
    console.error("שמירת הנתונים נכשלה", e);
  }
}

function persistSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
  } catch (e) {
    console.error("שמירת ההגדרות נכשלה", e);
  }
}

/**
 * Anything that wants to react to a data change without importing the store's
 * consumers (the reminder service registers here). Kept as a plain callback so
 * notifications.ts can depend on the store and not the other way round.
 */
const dataWatchers = new Set<() => void>();
/** Called after every data write. More than one service listens now (the
    reminder scheduler and the app-icon badge), so this is a set, not a slot. */
export function onDataChanged(cb: () => void): () => void {
  dataWatchers.add(cb);
  return () => dataWatchers.delete(cb);
}

/** The id-keyed lists: what sync compares, stamps and tombstones. */
const LISTS = [
  "areas",
  "tasks",
  "meetings",
  "classes",
  "trackItems",
  "birthdays",
  "days",
  "quotes",
  "goals",
  "notes",
  "noteCategories",
  "reminders",
  "journal",
  "habits",
] as const;
type ListKey = (typeof LISTS)[number];
type Stamped = { id: string; updatedAt?: number };

/** Deletions older than this are forgotten; every device has synced by then. */
const TOMBSTONE_TTL = 120 * 86_400_000;

/**
 * After an ordinary edit: every item that changed gets `updatedAt: now`, and
 * every item that disappeared gets a tombstone. That is what lets two devices
 * agree — the newer edit wins, and a deletion stays deleted.
 */
function stampChanges(before: AppData, after: AppData): AppData {
  const now = Date.now();
  const deleted: Record<string, number> = { ...(after.deleted ?? before.deleted ?? {}) };
  const out = { ...after } as AppData;
  for (const k of LISTS) {
    const prev = before[k] as unknown as Stamped[];
    const next = after[k] as unknown as Stamped[];
    if (!prev || !next || prev === next) continue;
    const prevById = new Map(prev.map((x) => [x.id, x]));
    const seen = new Set<string>();
    (out as unknown as Record<ListKey, Stamped[]>)[k] = next.map((x) => {
      seen.add(x.id);
      return prevById.get(x.id) === x ? x : { ...x, updatedAt: now };
    });
    for (const id of prevById.keys()) if (!seen.has(id)) deleted[id] = now;
  }
  for (const [id, at] of Object.entries(deleted)) {
    if (now - at > TOMBSTONE_TTL) delete deleted[id];
  }
  out.deleted = deleted;
  return out;
}

function mutate(fn: (d: AppData) => AppData, opts: { stamp?: boolean } = {}) {
  const before = state.data;
  const after = fn(before);
  // Merges and restores bring in OTHER devices' objects as they are; stamping
  // those "now" would make stale copies look like the newest edit.
  state = { ...state, data: opts.stamp === false ? after : stampChanges(before, after) };
  persistData();
  emit();
  // Completing or deleting a task used to leave its reminder scheduled in the
  // OS: it still fired hours later. Every write now re-syncs them.
  for (const cb of dataWatchers) cb();
}

function setSettings(next: Settings) {
  state = { ...state, settings: next };
  persistSettings();
  emit();
}

/**
 * Settings from a backup file (files from before v49 have none).
 *  - "replace": take theirs, as a restore should.
 *  - "fill": a merge — only what this phone still has at its default changes,
 *    so a new phone picks up the old one's choices (hidden מערכת, theme, the
 *    semester) without overriding anything set here on purpose.
 * Validated through the same loader as localStorage, so a bad file cannot
 * plant a bad value. onboarded/version stay this device's own.
 */
function adoptSettings(raw: unknown, mode: "replace" | "fill") {
  if (!raw || typeof raw !== "object") return;
  const theirs = validSettings(raw as Partial<Settings>);
  const mine = state.settings as unknown as Record<string, unknown>;
  // Normalized like a saved file, or a key the defaults leave out (hideClasses)
  // reads as "set here on purpose" and the backup's value is never taken.
  const defs = validSettings({}) as unknown as Record<string, unknown>;
  const next = { ...mine };
  for (const [k, v] of Object.entries(theirs as unknown as Record<string, unknown>)) {
    if (k === "onboarded" || k === "version" || k === "weekStart") continue;
    if (v === undefined) continue;
    if (mode === "replace" || mine[k] === undefined || mine[k] === defs[k]) next[k] = v;
  }
  setSettings(next as unknown as Settings);
}

// ---- React bindings --------------------------------------------------------
export function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function getState(): State {
  return state;
}

export function useData(): AppData {
  return useSyncExternalStore(subscribe, () => state.data);
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, () => state.settings);
}

// ---- repeating tasks -------------------------------------------------------
/** The next due date for a repeating task, or undefined when it does not repeat. */
function nextDue(task: Task): string | undefined {
  if (task.repeat === "none" || !task.dueDate) return undefined;
  if (task.repeat === "daily") return addDaysISO(task.dueDate, 1);
  if (task.repeat === "weekly") return addDaysISO(task.dueDate, 7);
  const d = fromISO(task.dueDate);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + 1);
  // Clamp to the last day of the target month (31 בינואר -> 28/29 בפברואר).
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return toISO(d);
}

// ---- actions ---------------------------------------------------------------
export const actions = {
  // ---- settings ----
  setSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
    setSettings({ ...state.settings, [key]: value });
  },

  // ---- areas ----
  addArea(input: Omit<Area, "id" | "order">): Area {
    const a: Area = {
      ...input,
      id: uid(),
      order: state.data.areas.length,
    };
    mutate((d) => ({ ...d, areas: [...d.areas, a] }));
    return a;
  },
  updateArea(id: string, patch: Partial<Area>) {
    mutate((d) => ({ ...d, areas: patchIn(d.areas, id, patch) }));
  },
  /** התוכנית שלי for an area — stamped so we can show when it was last edited. */

  deleteArea(id: string) {
    // Drop the area and unlink anything that pointed at it.
    mutate((d) => ({
      ...d,
      areas: without(d.areas, id),
      tasks: d.tasks.map((t) => (t.areaId === id ? { ...t, areaId: undefined } : t)),
      meetings: d.meetings.map((m) =>
        m.areaId === id ? { ...m, areaId: undefined } : m,
      ),
      classes: d.classes.map((c) =>
        c.areaId === id ? { ...c, areaId: undefined } : c,
      ),
      trackItems: d.trackItems.map((t) =>
        t.areaId === id ? { ...t, areaId: undefined } : t,
      ),
      birthdays: d.birthdays.map((b) =>
        b.areaId === id ? { ...b, areaId: undefined } : b,
      ),
      goals: d.goals.map((g) => (g.areaId === id ? { ...g, areaId: undefined } : g)),
      habits: d.habits.map((h) =>
        h.areaId === id ? { ...h, areaId: undefined } : h,
      ),
      notes: d.notes.map((n) => (n.areaId === id ? { ...n, areaId: undefined } : n)),
      journal: d.journal.map((e) =>
        e.areaId === id ? { ...e, areaId: undefined } : e,
      ),
    }));
  },
  reorderAreas(orderedIds: string[]) {
    const pos = new Map(orderedIds.map((id, i) => [id, i]));
    mutate((d) => ({
      ...d,
      areas: d.areas.map((a) => ({ ...a, order: pos.get(a.id) ?? a.order })),
    }));
  },

  // ---- tasks ----
  addTask(
    input: Omit<Task, "id" | "createdAt" | "done" | "completedAt">,
  ): Task {
    const t: Task = { ...input, id: uid(), done: false, createdAt: Date.now() };
    mutate((d) => ({ ...d, tasks: [t, ...d.tasks] }));
    return t;
  },
  /** Tasks made elsewhere with their own id (academic deadlines); one write. */
  putTasks(tasks: Task[]) {
    if (!tasks.length) return;
    mutate((d) => ({ ...d, tasks: [...tasks, ...d.tasks] }));
  },
  updateTask(id: string, patch: Partial<Task>) {
    mutate((d) => ({ ...d, tasks: patchIn(d.tasks, id, patch) }));
  },
  /**
   * Tick a task. Completing a repeating task also queues its next occurrence,
   * so a daily/weekly routine keeps flowing without re-typing it.
   */
  toggleTask(id: string) {
    const task = state.data.tasks.find((t) => t.id === id);
    if (!task) return;
    const done = !task.done;
    const spawn =
      done && task.repeat !== "none" && task.dueDate
        ? {
            ...task,
            id: uid(),
            done: false,
            completedAt: undefined,
            createdAt: Date.now(),
            dueDate: nextDue(task),
            subtasks: task.subtasks?.map((s) => ({ ...s, done: false })),
          }
        : null;
    mutate((d) => ({
      ...d,
      tasks: [
        ...(spawn ? [spawn] : []),
        ...d.tasks.map((t) =>
          t.id === id
            ? { ...t, done, completedAt: done ? Date.now() : undefined }
            : t,
        ),
      ],
      // A mission made from a milestone carries it along.
      goals: task.goalId
        ? d.goals.map((g) =>
            g.id === task.goalId && g.milestones.some((m) => m.taskId === id)
              ? {
                  ...g,
                  milestones: g.milestones.map((m) =>
                    m.taskId === id
                      ? { ...m, done, doneAt: done ? Date.now() : undefined }
                      : m,
                  ),
                }
              : g,
          )
        : d.goals,
    }));
  },
  toggleSubtask(taskId: string, subId: string) {
    mutate((d) => ({
      ...d,
      tasks: d.tasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              subtasks: (t.subtasks || []).map((s) =>
                s.id === subId ? { ...s, done: !s.done } : s,
              ),
            }
          : t,
      ),
    }));
  },
  deleteTask(id: string) {
    mutate((d) => ({
      ...d,
      tasks: without(d.tasks, id),
      goals: d.goals.map((g) =>
        g.milestones.some((m) => m.taskId === id)
          ? {
              ...g,
              milestones: g.milestones.map((m) =>
                m.taskId === id ? { ...m, taskId: undefined } : m,
              ),
            }
          : g,
      ),
    }));
  },
  reorderTasks(orderedIds: string[]) {
    const pos = new Map(orderedIds.map((id, i) => [id, i]));
    mutate((d) => ({
      ...d,
      tasks: d.tasks.map((t) =>
        pos.has(t.id) ? { ...t, order: pos.get(t.id) } : t,
      ),
    }));
  },
  reorderGoals(orderedIds: string[]) {
    const pos = new Map(orderedIds.map((id, i) => [id, i]));
    mutate((d) => ({
      ...d,
      goals: d.goals.map((g) =>
        pos.has(g.id) ? { ...g, order: pos.get(g.id) } : g,
      ),
    }));
  },
  clearCompletedTasks() {
    mutate((d) => ({ ...d, tasks: d.tasks.filter((t) => !t.done) }));
  },

  // ---- meetings ----
  addMeeting(input: Omit<Meeting, "id" | "createdAt">): Meeting {
    const m: Meeting = { ...input, id: uid(), createdAt: Date.now() };
    mutate((d) => ({ ...d, meetings: [m, ...d.meetings] }));
    return m;
  },
  updateMeeting(id: string, patch: Partial<Meeting>) {
    mutate((d) => ({ ...d, meetings: patchIn(d.meetings, id, patch) }));
  },
  deleteMeeting(id: string) {
    mutate((d) => ({ ...d, meetings: without(d.meetings, id) }));
  },

  // ---- quotes ----
  addQuote(input: Omit<Quote, "id" | "createdAt">): Quote {
    const q: Quote = { ...input, id: uid(), createdAt: Date.now() };
    mutate((d) => ({ ...d, quotes: [q, ...d.quotes] }));
    return q;
  },
  updateQuote(id: string, patch: Partial<Quote>) {
    mutate((d) => ({ ...d, quotes: patchIn(d.quotes, id, patch) }));
  },
  toggleQuoteFavorite(id: string) {
    const q = state.data.quotes.find((x) => x.id === id);
    if (q) actions.updateQuote(id, { favorite: !q.favorite });
  },
  deleteQuote(id: string) {
    mutate((d) => ({ ...d, quotes: without(d.quotes, id) }));
  },

  // ---- goals ----
  addGoal(input: Omit<Goal, "id" | "createdAt">): Goal {
    const g: Goal = { ...input, id: uid(), createdAt: Date.now() };
    mutate((d) => ({ ...d, goals: [g, ...d.goals] }));
    return g;
  },
  updateGoal(id: string, patch: Partial<Goal>) {
    mutate((d) => ({ ...d, goals: patchIn(d.goals, id, patch) }));
  },
  deleteGoal(id: string) {
    mutate((d) => ({
      ...d,
      // Goals that served a deleted שאיפה stay — they just stop pointing at it.
      goals: without(d.goals, id).map((g) =>
        g.aspirationId === id ? { ...g, aspirationId: undefined } : g,
      ),
      tasks: d.tasks.map((t) => (t.goalId === id ? { ...t, goalId: undefined } : t)),
    }));
  },
  addMilestone(goalId: string, title: string) {
    const ms: Milestone = { id: uid(), title, done: false };
    mutate((d) => ({
      ...d,
      goals: d.goals.map((g) =>
        g.id === goalId ? { ...g, milestones: [...g.milestones, ms] } : g,
      ),
    }));
  },
  toggleMilestone(goalId: string, msId: string) {
    const ms = state.data.goals
      .find((g) => g.id === goalId)
      ?.milestones.find((m) => m.id === msId);
    if (!ms) return;
    const done = !ms.done;
    const now = Date.now();
    mutate((d) => ({
      ...d,
      goals: d.goals.map((g) =>
        g.id === goalId
          ? {
              ...g,
              milestones: g.milestones.map((m) =>
                m.id === msId ? { ...m, done, doneAt: done ? now : undefined } : m,
              ),
            }
          : g,
      ),
      // …and the mission it became follows along.
      tasks: ms.taskId
        ? d.tasks.map((t) =>
            t.id === ms.taskId ? { ...t, done, completedAt: done ? now : undefined } : t,
          )
        : d.tasks,
    }));
  },
  updateMilestone(goalId: string, msId: string, patch: Partial<Milestone>) {
    const ms = state.data.goals
      .find((g) => g.id === goalId)
      ?.milestones.find((m) => m.id === msId);
    mutate((d) => ({
      ...d,
      goals: d.goals.map((g) =>
        g.id === goalId
          ? {
              ...g,
              milestones: g.milestones.map((m) => (m.id === msId ? { ...m, ...patch } : m)),
            }
          : g,
      ),
      // A renamed milestone renames its mission too.
      tasks:
        ms?.taskId && patch.title
          ? d.tasks.map((t) => (t.id === ms.taskId ? { ...t, title: patch.title! } : t))
          : d.tasks,
    }));
  },
  /** The open milestones in their new order; finished ones keep their place after. */
  reorderMilestones(goalId: string, orderedOpenIds: string[]) {
    mutate((d) => ({
      ...d,
      goals: d.goals.map((g) => {
        if (g.id !== goalId) return g;
        const byId = new Map(g.milestones.map((m) => [m.id, m]));
        const open = orderedOpenIds.map((id) => byId.get(id)).filter(Boolean) as Milestone[];
        const rest = g.milestones.filter((m) => !orderedOpenIds.includes(m.id));
        return { ...g, milestones: [...open, ...rest] };
      }),
    }));
  },
  /** Turn a milestone into a regular mission for today, linked to the goal. */
  milestoneToTask(goalId: string, msId: string): Task | undefined {
    const goal = state.data.goals.find((g) => g.id === goalId);
    const ms = goal?.milestones.find((m) => m.id === msId);
    if (!goal || !ms || ms.taskId) return undefined;
    const t: Task = {
      id: uid(),
      title: ms.title,
      goalId,
      areaId: goal.areaId,
      scope: "day",
      priority: goal.priority,
      dueDate: todayISO(),
      reminder: "none",
      repeat: "none",
      done: ms.done,
      completedAt: ms.done ? ms.doneAt : undefined,
      createdAt: Date.now(),
    };
    mutate((d) => ({
      ...d,
      tasks: [t, ...d.tasks],
      goals: d.goals.map((g) =>
        g.id === goalId
          ? {
              ...g,
              milestones: g.milestones.map((m) => (m.id === msId ? { ...m, taskId: t.id } : m)),
            }
          : g,
      ),
    }));
    return t;
  },
  deleteMilestone(goalId: string, msId: string) {
    mutate((d) => ({
      ...d,
      goals: d.goals.map((g) =>
        g.id === goalId
          ? { ...g, milestones: g.milestones.filter((m) => m.id !== msId) }
          : g,
      ),
    }));
  },

  // ---- ימי הולדת ----
  addBirthday(input: Omit<Birthday, "id" | "createdAt">): Birthday {
    const b: Birthday = { ...input, id: uid(), createdAt: Date.now() };
    mutate((d) => ({ ...d, birthdays: [...d.birthdays, b] }));
    return b;
  },
  updateBirthday(id: string, patch: Partial<Birthday>) {
    mutate((d) => ({ ...d, birthdays: patchIn(d.birthdays, id, patch) }));
  },
  deleteBirthday(id: string) {
    mutate((d) => ({ ...d, birthdays: without(d.birthdays, id) }));
  },

  // ---- מעקב ----
  addTrackItem(input: Omit<TrackItem, "id" | "createdAt" | "done">): TrackItem {
    const t: TrackItem = { ...input, id: uid(), done: false, createdAt: Date.now() };
    mutate((d) => ({ ...d, trackItems: [t, ...d.trackItems] }));
    return t;
  },
  updateTrackItem(id: string, patch: Partial<TrackItem>) {
    mutate((d) => ({ ...d, trackItems: patchIn(d.trackItems, id, patch) }));
  },
  toggleTrackItem(id: string) {
    const t = state.data.trackItems.find((x) => x.id === id);
    if (!t) return;
    actions.updateTrackItem(id, {
      done: !t.done,
      completedAt: !t.done ? Date.now() : undefined,
    });
  },
  /**
   * Drag-and-drop lands here: the band an item was dropped into IS its
   * priority, and its position inside that band is the manual order. One
   * mutation so the list never repaints half-moved.
   */
  moveTrackItem(id: string, priority: TrackItem["priority"], orderedIds: string[]) {
    const pos = new Map(orderedIds.map((x, i) => [x, i]));
    mutate((d) => ({
      ...d,
      trackItems: d.trackItems.map((t) =>
        t.id === id
          ? { ...t, priority, order: pos.get(t.id) ?? t.order }
          : pos.has(t.id)
            ? { ...t, order: pos.get(t.id) }
            : t,
      ),
    }));
  },
  deleteTrackItem(id: string) {
    mutate((d) => ({ ...d, trackItems: without(d.trackItems, id) }));
  },

  // ---- מערכת שעות ----
  addClass(input: Omit<ClassSlot, "id" | "createdAt">): ClassSlot {
    const c: ClassSlot = { ...input, id: uid(), createdAt: Date.now() };
    mutate((d) => ({ ...d, classes: [...d.classes, c] }));
    return c;
  },
  updateClass(id: string, patch: Partial<ClassSlot>) {
    mutate((d) => ({ ...d, classes: patchIn(d.classes, id, patch) }));
  },
  deleteClass(id: string) {
    mutate((d) => ({ ...d, classes: without(d.classes, id) }));
  },

  // ---- פתקים ----
  addNote(input: Omit<Note, "id" | "createdAt" | "updatedAt">): Note {
    const now = Date.now();
    // Capture never sorts: a new idea goes to the inbox unless told otherwise.
    const n: Note = { status: "inbox", ...input, id: uid(), createdAt: now, updatedAt: now };
    mutate((d) => ({ ...d, notes: [n, ...d.notes] }));
    return n;
  },
  updateNote(id: string, patch: Partial<Note>) {
    mutate((d) => ({
      ...d,
      notes: patchIn(d.notes, id, { ...patch, updatedAt: Date.now() }),
    }));
  },
  toggleNotePin(id: string) {
    const n = state.data.notes.find((x) => x.id === id);
    if (n) actions.updateNote(id, { pinned: !n.pinned });
  },
  deleteNote(id: string) {
    mutate((d) => ({ ...d, notes: without(d.notes, id) }));
  },
  // ---- note categories ----
  addNoteCategory(input: Omit<NoteCategory, "id" | "createdAt">): NoteCategory {
    const c: NoteCategory = { ...input, id: uid(), createdAt: Date.now() };
    mutate((d) => ({ ...d, noteCategories: [...d.noteCategories, c] }));
    return c;
  },
  updateNoteCategory(id: string, patch: Partial<NoteCategory>) {
    mutate((d) => ({ ...d, noteCategories: patchIn(d.noteCategories, id, patch) }));
  },
  /** Its notes are kept: they move to the first category that remains. */
  deleteNoteCategory(id: string) {
    mutate((d) => {
      const rest = d.noteCategories.filter((c) => c.id !== id);
      const to = rest[0]?.id;
      return {
        ...d,
        noteCategories: rest,
        notes: d.notes.map((n) =>
          (n.categoryId ?? legacyCategory(n)) === id
            ? { ...n, categoryId: to, updatedAt: Date.now() }
            : n,
        ),
      };
    });
  },
  reorderNoteCategories(orderedIds: string[]) {
    const pos = new Map(orderedIds.map((id, i) => [id, i]));
    mutate((d) => ({
      ...d,
      noteCategories: d.noteCategories.map((c) =>
        pos.has(c.id) ? { ...c, order: pos.get(c.id) } : c,
      ),
    }));
  },
  setIdeaStatus(id: string, status: IdeaStatus) {
    actions.updateNote(id, { status });
  },

  // ---- דף היום ----
  /** Create-or-patch the page of one date. Every day-page write goes here. */
  patchDay(date: string, patch: (p: DayPage) => DayPage) {
    const id = `day-${date}`;
    const now = Date.now();
    mutate((d) => {
      const have = d.days.find((x) => x.id === id);
      const base: DayPage = have ?? { id, date, answers: [], createdAt: now, updatedAt: now };
      const next = { ...patch(base), updatedAt: now };
      return {
        ...d,
        days: have ? d.days.map((x) => (x.id === id ? next : x)) : [...d.days, next],
      };
    });
  },
  setDayMood(date: string, mood: Mood | undefined) {
    actions.patchDay(date, (p) => ({ ...p, mood }));
  },
  setDayAnswer(date: string, slot: string, prompt: string, text: string) {
    actions.patchDay(date, (p) => {
      const rest = p.answers.filter((a) => a.slot !== slot);
      return { ...p, answers: text.trim() ? [...rest, { slot, prompt, text }] : rest };
    });
  },
  setDayNote(date: string, note: string) {
    actions.patchDay(date, (p) => ({ ...p, note: note.trim() ? note : undefined }));
  },

  // ---- יומן ----
  addJournalEntry(input: Omit<JournalEntry, "id" | "createdAt">): JournalEntry {
    const e: JournalEntry = { ...input, id: uid(), createdAt: Date.now() };
    mutate((d) => ({ ...d, journal: [e, ...d.journal] }));
    return e;
  },
  updateJournalEntry(id: string, patch: Partial<JournalEntry>) {
    mutate((d) => ({ ...d, journal: patchIn(d.journal, id, patch) }));
  },
  deleteJournalEntry(id: string) {
    mutate((d) => ({ ...d, journal: without(d.journal, id) }));
  },

  // ---- habits ----
  addHabit(input: Omit<Habit, "id" | "createdAt">): Habit {
    const maxOrder = Math.max(-1, ...state.data.habits.map((x) => x.order ?? -1));
    const h: Habit = {
      order: maxOrder + 1,
      ...input,
      id: uid(),
      createdAt: Date.now(),
    };
    mutate((d) => ({ ...d, habits: [...d.habits, h] }));
    return h;
  },
  updateHabit(id: string, patch: Partial<Habit>) {
    mutate((d) => ({ ...d, habits: patchIn(d.habits, id, patch) }));
  },
  deleteHabit(id: string) {
    mutate((d) => {
      const logs = { ...d.habitLogs };
      delete logs[id];
      return { ...d, habits: without(d.habits, id), habitLogs: logs };
    });
  },
  /** Manual habit order (drag on the home screen). */
  reorderHabits(orderedIds: string[]) {
    const pos = new Map(orderedIds.map((id, i) => [id, i]));
    mutate((d) => ({
      ...d,
      habits: d.habits.map((h) =>
        pos.has(h.id) ? { ...h, order: pos.get(h.id) } : h,
      ),
    }));
  },
  /** Set an exact count for a day — used by the drag-to-set step bar. */
  setHabitCount(habitId: string, date: string, count: number) {
    mutate((d) => {
      const habit = d.habits.find((h) => h.id === habitId);
      const max = habit?.target ?? 1;
      const next = Math.max(0, Math.min(max, Math.round(count)));
      const forHabit = { ...(d.habitLogs[habitId] || {}) };
      if (next === 0) delete forHabit[date];
      else forHabit[date] = next;
      return { ...d, habitLogs: { ...d.habitLogs, [habitId]: forHabit } };
    });
  },
  /** התוכנית of a שאיפה. */
  setGoalPlan(id: string, plan: string) {
    mutate((d) => ({
      ...d,
      goals: patchIn(d.goals, id, {
        plan: plan.trim() || undefined,
        planUpdatedAt: plan.trim() ? Date.now() : undefined,
      }),
    }));
  },

  /** Tick (or bump) a habit for a day. `delta` of -1 steps back down. */
  logHabit(habitId: string, date: string, delta = 1) {
    mutate((d) => {
      const habit = d.habits.find((h) => h.id === habitId);
      const max = habit?.target ?? 1;
      const forHabit = { ...(d.habitLogs[habitId] || {}) };
      const next = Math.max(0, Math.min(max, (forHabit[date] || 0) + delta));
      if (next === 0) delete forHabit[date];
      else forHabit[date] = next;
      return { ...d, habitLogs: { ...d.habitLogs, [habitId]: forHabit } };
    });
  },
  /** Full tick / untick for a day (used by the weekly grid). */
  setHabitDone(habitId: string, date: string, done: boolean) {
    mutate((d) => {
      const habit = d.habits.find((h) => h.id === habitId);
      const forHabit = { ...(d.habitLogs[habitId] || {}) };
      if (done) forHabit[date] = habit?.target ?? 1;
      else delete forHabit[date];
      return { ...d, habitLogs: { ...d.habitLogs, [habitId]: forHabit } };
    });
  },

  // ---- backup ----
  exportJSON(): string {
    return JSON.stringify(
      {
        app: "maslul",
        version: 1,
        exportedAt: Date.now(),
        data: state.data,
        settings: state.settings,
      },
      null,
      2,
    );
  },
  /** Accepts both a raw AppData dump and a wrapped {data:...} backup file. */
  /**
   * Merge another device's backup into this one instead of replacing it.
   *
   * Items are matched by id: the newer copy wins, and anything the other
   * device has that this one does not is added. That is what makes
   * export-here / import-there work as a two-way sync rather than a
   * whoever-imported-last-wins overwrite.
   */
  mergeJSON(json: string): boolean {
    try {
      const parsed = JSON.parse(json) as Record<string, unknown>;
      const payload = (
        parsed && typeof parsed === "object" && "data" in parsed
          ? (parsed as { data: unknown }).data
          : parsed
      ) as Partial<AppData>;
      if (!payload || typeof payload !== "object") return false;

      /** Newest copy of each id, by whichever timestamp the item carries. */
      const stamp = (x: Record<string, unknown>): number =>
        (typeof x.updatedAt === "number" ? x.updatedAt : 0) ||
        (typeof x.completedAt === "number" ? x.completedAt : 0) ||
        (typeof x.createdAt === "number" ? x.createdAt : 0);

      // The starter data a fresh install begins with (areas, habits, quotes,
      // note categories) has fixed ids and a "created now" stamp. On a new
      // phone that made it look NEWER than the user's own edited copies, so
      // merging a backup into a new phone kept "מטרות" over the renamed area,
      // and brought back starters the old phone had deleted long ago.
      // An untouched starter here is not an edit: the backup's copy always
      // wins, and if the backup no longer has it, it was removed there.
      const look = (x: Record<string, unknown>): string =>
        JSON.stringify(
          ["name", "title", "text", "author", "icon", "emoji", "color", "days", "target", "archived"].map(
            (k) => x[k] ?? null,
          ),
        );
      const seeds = (() => {
        const f = freshData();
        return new Map(
          [...f.areas, ...f.habits, ...f.quotes, ...f.noteCategories].map((x) => [
            x.id,
            look(x as unknown as Record<string, unknown>),
          ]),
        );
      })();
      const untouchedSeed = (x: Record<string, unknown>): boolean =>
        seeds.get(x.id as string) === look(x);

      // Deletions from both sides. An item survives only if it was edited
      // after it was deleted (someone brought it back on purpose).
      const deleted: Record<string, number> = { ...(state.data.deleted ?? {}) };
      const theirDeleted = (payload.deleted ?? {}) as Record<string, number>;
      for (const [id, at] of Object.entries(theirDeleted)) {
        if (typeof at === "number") deleted[id] = Math.max(deleted[id] ?? 0, at);
      }

      const mergeList = <T extends { id: string }>(mine: T[], theirs: unknown): T[] => {
        const by = new Map<string, T>();
        const theirIds = new Set<string>();
        if (Array.isArray(theirs)) {
          for (const item of theirs as T[]) {
            if (item && typeof item.id === "string") theirIds.add(item.id);
          }
        }
        for (const item of mine) {
          // A starter this phone never touched, gone from the other device.
          if (
            Array.isArray(theirs) &&
            !theirIds.has(item.id) &&
            untouchedSeed(item as unknown as Record<string, unknown>)
          ) {
            continue;
          }
          by.set(item.id, item);
        }
        if (Array.isArray(theirs)) {
          for (const item of theirs as T[]) {
            if (!item || typeof item.id !== "string") continue;
            const have = by.get(item.id);
            // Their untouched starter: nothing to bring. Here it is either kept
            // (maybe edited) or was removed on purpose.
            if (untouchedSeed(item as unknown as Record<string, unknown>)) {
              if (!have && !mine.length) by.set(item.id, item);
              continue;
            }
            if (
              !have ||
              untouchedSeed(have as unknown as Record<string, unknown>) ||
              stamp(item as unknown as Record<string, unknown>) >
                stamp(have as unknown as Record<string, unknown>)
            ) {
              by.set(item.id, item);
            }
          }
        }
        return [...by.values()].filter(
          (x) =>
            !deleted[x.id] || stamp(x as unknown as Record<string, unknown>) > deleted[x.id],
        );
      };

      mutate((d) => ({
        ...d,
        areas: mergeList(d.areas, Array.isArray(payload.areas) ? migrateAreas(payload.areas, []) : undefined),
        // Academic tasks have a fixed id per deadline, but never keep two for one.
        tasks: (() => {
          const best = new Map<string, Task>();
          const merged = mergeList(d.tasks, payload.tasks);
          for (const t of merged) {
            if (!t.academicUid) continue;
            const have = best.get(t.academicUid);
            const st = (x: Task) =>
              (x as Task & { updatedAt?: number }).updatedAt ?? x.completedAt ?? x.createdAt ?? 0;
            if (!have || st(t) > st(have)) best.set(t.academicUid, t);
          }
          return merged.filter((t) => !t.academicUid || best.get(t.academicUid) === t);
        })(),
        meetings: mergeList(d.meetings, Array.isArray(payload.meetings) ? migrateMeetings(payload.meetings) : undefined),
        classes: mergeList(d.classes, payload.classes),
        trackItems: mergeList(d.trackItems, payload.trackItems),
        birthdays: mergeList(d.birthdays, payload.birthdays),
        days: mergeList(d.days, payload.days),
        quotes: mergeList(d.quotes, payload.quotes),
        goals: mergeList(d.goals, Array.isArray(payload.goals) ? migrateGoals(payload.goals) : undefined),
        notes: mergeList(d.notes, payload.notes),
        noteCategories: mergeList(d.noteCategories, payload.noteCategories),
        reminders: mergeList(d.reminders, payload.reminders),
        journal: mergeList(d.journal, payload.journal),
        habits: mergeList(d.habits, Array.isArray(payload.habits) ? migrateHabits(payload.habits, []) : undefined),
        // Habit logs are per-day counters: keep the higher of the two, so a
        // day ticked on either device survives.
        habitLogs: (() => {
          const out = { ...d.habitLogs };
          const theirs = (payload.habitLogs || {}) as AppData["habitLogs"];
          for (const [habitId, days] of Object.entries(theirs)) {
            out[habitId] = { ...(out[habitId] || {}) };
            for (const [iso, v] of Object.entries(days || {})) {
              out[habitId][iso] = Math.max(out[habitId][iso] || 0, v as number);
            }
          }
          return out;
        })(),
        deleted,
      }), { stamp: false });
      adoptSettings(parsed.settings, "fill");
      return true;
    } catch {
      return false;
    }
  },

  importJSON(json: string): boolean {
    try {
      const parsed = JSON.parse(json) as Record<string, unknown>;
      const payload = (
        parsed && typeof parsed === "object" && "data" in parsed
          ? (parsed as { data: unknown }).data
          : parsed
      ) as Partial<AppData>;
      if (!payload || typeof payload !== "object") return false;
      const base = freshData();
      mutate(() => ({
        areas: migrateAreas(payload.areas, base.areas),
        tasks: arr<Task>(payload.tasks),
        meetings: migrateMeetings(payload.meetings),
        classes: arr<ClassSlot>(payload.classes),
        trackItems: arr<TrackItem>(payload.trackItems),
        birthdays: arr<Birthday>(payload.birthdays),
        days: arr<DayPage>(payload.days),
        quotes: Array.isArray(payload.quotes) ? payload.quotes : [],
        goals: migrateGoals(payload.goals),
        notes: arr<Note>(payload.notes),
        noteCategories: Array.isArray(payload.noteCategories)
          ? (payload.noteCategories as NoteCategory[])
          : defaultNoteCategories(),
        reminders: arr<Reminder>(payload.reminders),
        journal: arr<JournalEntry>(payload.journal),
        habits: migrateHabits(payload.habits, []),
        habitLogs:
          payload.habitLogs && typeof payload.habitLogs === "object"
            ? payload.habitLogs
            : {},
        deleted:
          payload.deleted && typeof payload.deleted === "object" ? payload.deleted : {},
      }), { stamp: false });
      adoptSettings(parsed.settings, "replace");
      return true;
    } catch {
      return false;
    }
  },
  eraseAll() {
    mutate(() => freshData(), { stamp: false });
  },
};
