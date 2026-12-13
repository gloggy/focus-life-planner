// ---------------------------------------------------------------------------
// 🧭 סוכן המשימות — the phone's side of the task coach.
//
// A scheduled cloud agent walks every life area each evening. It cannot read
// this phone, so the app pushes a compact snapshot (open tasks, recent done,
// goals) to /api/digest?coach=1, sealed with the same personal key as the
// morning report. The agent writes back a check-in — a picture per area,
// questions and suggestions — and the answers given here go back to it.
//
// Quick answers act on the data right here (✅ ticks the task, 🔄 marks it in
// progress…); the agent only learns what happened.
// ---------------------------------------------------------------------------

import { actions, getState, onDataChanged } from "./store";
import { digestState, onDigestChange } from "./digest";
import { addDaysISO, todayISO, uid } from "./util";
import type { AppData, TaskStage } from "./types";

export interface CoachArea {
  areaId?: string;
  name: string;
  /** good = מתקדם, watch = לשים לב, stuck = תקוע */
  status?: "good" | "watch" | "stuck";
  note?: string;
}

export interface CoachQuestion {
  id: string;
  text: string;
  /** "status" = about one task (quick buttons act on it); "choice"; "open". */
  kind?: "status" | "choice" | "open";
  taskId?: string;
  areaId?: string;
  options?: string[];
}

export interface CoachSuggestion {
  id: string;
  kind: "addTask" | "addSubtask" | "setStage";
  title?: string;
  taskId?: string;
  areaId?: string;
  stage?: TaskStage;
  dueDate?: string;
  why?: string;
}

export interface CoachCheckin {
  headline: string;
  summary?: string;
  /** The few things that matter most right now. */
  focus?: string[];
  areas?: CoachArea[];
  questions?: CoachQuestion[];
  suggestions?: CoachSuggestion[];
  date?: string;
}

export interface CoachData {
  checkin?: CoachCheckin;
  checkinAt?: number;
  snapshotAt?: number;
  answers: Array<{ qid: string; choice?: string; text?: string; at: number }>;
}

const CACHE = "maslul.coach.cache.v1";
const SENT = "maslul.coach.sent.v1";

let snap: CoachData | null = (() => {
  try {
    const raw = localStorage.getItem(CACHE);
    return raw ? (JSON.parse(raw) as CoachData) : null;
  } catch {
    return null;
  }
})();
const listeners = new Set<() => void>();

export function coachSnapshot(): CoachData | null {
  return snap;
}

export function onCoachChange(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function set(next: CoachData) {
  snap = next;
  try {
    localStorage.setItem(CACHE, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  for (const l of listeners) l();
}

async function call(body?: unknown): Promise<CoachData> {
  const key = digestState().key;
  if (!key) throw new Error("no key");
  const res = await fetch("/api/digest?coach=1", {
    method: body ? "POST" : "GET",
    cache: "no-store",
    headers: { "x-digest-key": key, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(String(res.status));
  const c = (await res.json()) as CoachData & { snapshot?: unknown; notes?: unknown };
  const { snapshot: _s, notes: _n, ...keep } = c;
  void _s;
  void _n;
  const next = { ...keep, answers: keep.answers ?? [] };
  set(next);
  return next;
}

export function loadCoach(): Promise<CoachData> {
  return call();
}

// ---- the snapshot the agent reads ---------------------------------------------

const cut = (s: string | undefined, n: number) => (s && s.length > n ? `${s.slice(0, n)}…` : s);

export function buildSnapshot(d: AppData) {
  const today = todayISO();
  const twoWeeksAgo = Date.now() - 14 * 86_400_000;
  return {
    today,
    areas: [...d.areas]
      .sort((a, b) => a.order - b.order)
      .map((a) => ({ id: a.id, name: a.name, icon: a.icon, plan: cut(a.plan, 400) })),
    tasks: d.tasks
      .filter((t) => !t.done || (t.completedAt ?? 0) > twoWeeksAgo)
      .slice(0, 400)
      .map((t) => ({
        id: t.id,
        title: t.title,
        areaId: t.areaId,
        goalId: t.goalId,
        stage: t.done ? "done" : (t.stage ?? "todo"),
        priority: t.priority,
        dueDate: t.dueDate,
        createdAt: new Date(t.createdAt).toISOString().slice(0, 10),
        completedAt: t.completedAt ? new Date(t.completedAt).toISOString().slice(0, 10) : undefined,
        notes: cut(t.notes, 200),
        subtasks: t.subtasks?.map((s) => ({ title: s.title, done: s.done })),
        academic: t.academicUid ? true : undefined,
      })),
    goals: d.goals
      .filter((g) => g.status !== "done")
      .map((g) => ({
        id: g.id,
        title: g.title,
        areaId: g.areaId,
        horizon: g.horizon,
        status: g.status,
        targetDate: g.targetDate,
        why: cut(g.why, 200),
        plan: cut(g.plan, 400),
        openMilestones: g.milestones.filter((m) => !m.done).map((m) => m.title).slice(0, 10),
      })),
    track: d.trackItems
      .filter((t) => !t.done)
      .map((t) => ({ title: t.title, areaId: t.areaId, priority: t.priority })),
    moods: d.days
      .filter((p) => p.mood && p.date >= addDaysISO(today, -7))
      .map((p) => ({ date: p.date, mood: p.mood })),
  };
}

let timer: ReturnType<typeof setTimeout> | undefined;

async function pushSnapshot() {
  if (!digestState().key || !navigator.onLine) return;
  const snapshot = buildSnapshot(getState().data);
  const text = JSON.stringify(snapshot);
  try {
    if (localStorage.getItem(SENT) === text) return;
  } catch {
    /* ignore */
  }
  try {
    await call({ snapshot });
    localStorage.setItem(SENT, text);
  } catch {
    /* offline — the next change tries again */
  }
}

/** Keep the agent's view fresh: on start, a few seconds after each change, on return. */
export function startCoach() {
  const soon = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void pushSnapshot(), 4000);
  };
  const fetchNow = () => {
    if (digestState().key && navigator.onLine) void loadCoach().catch(() => undefined);
  };
  onDataChanged(soon);
  onDigestChange(() => {
    soon();
    fetchNow();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      fetchNow();
      soon();
    }
  });
  fetchNow();
  soon();
}

// ---- answering ----------------------------------------------------------------

export type QuickAnswer = "done" | "doing" | "later" | "idea" | "drop";

export const QUICK: Array<{ value: QuickAnswer; label: string }> = [
  { value: "done", label: "✅ בוצע" },
  { value: "doing", label: "🔄 בתהליך" },
  { value: "later", label: "📅 לדחות בשבוע" },
  { value: "idea", label: "💭 רק שוקל" },
  { value: "drop", label: "🗑️ לוותר" },
];

/** Act on the task right here, then tell the agent. */
export function answerQuestion(q: CoachQuestion, choice?: string, text?: string) {
  const task = q.taskId ? getState().data.tasks.find((t) => t.id === q.taskId) : undefined;
  if (task) {
    switch (choice as QuickAnswer) {
      case "done":
        if (!task.done) actions.toggleTask(task.id);
        break;
      case "doing":
        actions.updateTask(task.id, { stage: "doing" });
        break;
      case "idea":
        actions.updateTask(task.id, { stage: "idea" });
        break;
      case "later":
        actions.updateTask(task.id, { dueDate: addDaysISO(task.dueDate && task.dueDate > todayISO() ? task.dueDate : todayISO(), 7) });
        break;
      case "drop":
        actions.deleteTask(task.id);
        break;
    }
  }
  return sendAnswer(q.id, q.text, choice, text);
}

export function answerSuggestion(s: CoachSuggestion, accept: boolean) {
  if (accept) {
    const d = getState().data;
    if (s.kind === "addTask" && s.title) {
      actions.addTask({
        title: s.title,
        areaId: d.areas.some((a) => a.id === s.areaId) ? s.areaId : undefined,
        scope: "day",
        priority: 2,
        dueDate: s.dueDate,
        reminder: "none",
        repeat: "none",
        stage: s.stage && s.stage !== "todo" ? s.stage : undefined,
      });
    } else if (s.kind === "addSubtask" && s.taskId && s.title) {
      const t = d.tasks.find((x) => x.id === s.taskId);
      if (t) actions.updateTask(t.id, { subtasks: [...(t.subtasks ?? []), { id: uid(), title: s.title, done: false }] });
    } else if (s.kind === "setStage" && s.taskId && s.stage) {
      actions.updateTask(s.taskId, { stage: s.stage });
    }
  }
  return sendAnswer(s.id, s.title ?? s.why, accept ? "accepted" : "rejected");
}

async function sendAnswer(qid: string, question?: string, choice?: string, text?: string) {
  const at = Date.now();
  // Shown as answered at once, even offline.
  if (snap) set({ ...snap, answers: [...snap.answers.filter((a) => a.qid !== qid), { qid, choice, text, at }] });
  try {
    await call({ answer: { qid, question, choice, text } });
    void pushSnapshot();
  } catch {
    /* kept locally; shown as answered */
  }
}

/** A free message to the agent, outside any question. */
export function tellCoach(text: string) {
  return sendAnswer(`free-${uid()}`, "הודעה חופשית", undefined, text);
}
