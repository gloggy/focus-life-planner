// ---------------------------------------------------------------------------
// 🎓 → ✅ Homework, projects and labs due in the next two weeks become regular
// tasks under לימודים, and "done" travels both ways: ticking the task ticks the
// report line (which the cloud agent reads), and a line ticked in the report
// ticks the task.
//
// Each deadline gets a fixed task id (acad-<uid>), so two phones that both
// create it merge into one task, and a deletion's tombstone covers both. Every
// uid ever turned into a task is also remembered here, so a task the user
// deleted is never made again.
// ---------------------------------------------------------------------------

import { actions, getState, onDataChanged } from "./store";
import {
  academicDoneText,
  academicSnapshot,
  digestState,
  isDigestDone,
  loadAcademic,
  onAcademicChange,
  onDigestChange,
  toggleDigestDone,
  type AcademicItem,
} from "./digest";
import { addDaysISO, todayISO } from "./util";
import type { Area, Task } from "./types";

const STORE = "maslul.academic.tasks.v1";
const KINDS = new Set(["hw", "project", "lab"]);

/** Per uid: the report line, the item's date and the done state last agreed on. */
interface Link {
  text: string;
  date: string;
  done: boolean;
}
interface Memory {
  seen: string[];
  links: Record<string, Link>;
}

function read(): Memory {
  try {
    const m = JSON.parse(localStorage.getItem(STORE) || "{}") as Partial<Memory>;
    return { seen: m.seen ?? [], links: m.links ?? {} };
  } catch {
    return { seen: [], links: {} };
  }
}

function write(m: Memory) {
  try {
    localStorage.setItem(STORE, JSON.stringify(m));
  } catch {
    /* ignore */
  }
}

const taskId = (uid: string) => `acad-${uid}`;

/** The לימודים area — or the nearest study area — made if there is none. */
function studyArea(areas: Area[]): string {
  const exact = areas.find((a) => a.name.trim() === "לימודים");
  const near =
    exact ??
    areas.find((a) => a.name.includes("לימוד")) ??
    areas.find((a) => /study|school|אוניברסיט|תואר/i.test(a.name));
  if (near) return near.id;
  return actions.addArea({ name: "לימודים", icon: "📚", color: "#60a5fa", kind: "custom" }).id;
}

let running = false;
let again = false;

function sync() {
  if (running) {
    again = true;
    return;
  }
  running = true;
  try {
    do {
      again = false;
      pass();
    } while (again);
  } finally {
    running = false;
  }
}

function pass() {
  const mem = read();
  if (!digestState().key) {
    // Removing the key empties the report's tick list. Forget what was agreed,
    // so a key entered again cannot read as "unticked there" and untick tasks.
    if (Object.keys(mem.links).length) write({ seen: mem.seen, links: {} });
    return;
  }
  const seen = new Set(mem.seen);
  const { tasks, areas, deleted } = getState().data;
  const byUid = new Map<string, Task>();
  for (const t of tasks) if (t.academicUid) byUid.set(t.academicUid, t);
  let changed = false;

  // 1. New deadlines → tasks; moved deadlines → moved tasks.
  const items = academicSnapshot()?.items ?? [];
  const today = todayISO();
  const until = addDaysISO(today, 14);
  const fresh: Task[] = [];
  let areaId: string | undefined;
  for (const item of items) {
    const link = mem.links[item.uid];
    const task = byUid.get(item.uid);
    if (task) {
      // A done task keeps its date; if it is unticked later, it moves then.
      if (link && link.date !== item.date && !task.done) {
        if (task.dueDate !== item.date) actions.updateTask(task.id, { dueDate: item.date });
        mem.links[item.uid] = { ...link, date: item.date, text: academicDoneText(item) };
        changed = true;
      }
      continue;
    }
    if (!KINDS.has(item.kind) || item.date < today || item.date > until) continue;
    if (seen.has(item.uid) || deleted?.[taskId(item.uid)]) continue;
    const text = academicDoneText(item);
    if (isDigestDone(text)) continue;
    areaId ??= studyArea(areas);
    fresh.push(newTask(item, areaId));
    seen.add(item.uid);
    mem.links[item.uid] = { text, date: item.date, done: false };
    changed = true;
  }
  if (fresh.length) actions.putTasks(fresh);

  // 2. Done, both ways. Whichever side moved since the last agreement wins;
  // with nothing agreed yet (a task merged from another phone), done wins.
  for (const t of getState().data.tasks) {
    if (!t.academicUid) continue;
    const item = items.find((i) => i.uid === t.academicUid);
    const link = mem.links[t.academicUid] ?? (item
      ? { text: academicDoneText(item), date: item.date, done: t.done }
      : undefined);
    if (!link) continue;
    if (!seen.has(t.academicUid)) {
      seen.add(t.academicUid);
      changed = true;
    }
    const acad = isDigestDone(link.text);
    if (t.done !== acad) {
      const taskMoved = mem.links[t.academicUid] ? t.done !== link.done : t.done;
      if (taskMoved) toggleDigestDone(link.text);
      else actions.toggleTask(t.id);
    }
    const done = isDigestDone(link.text);
    if (mem.links[t.academicUid]?.done !== done || !mem.links[t.academicUid]) {
      mem.links[t.academicUid] = { ...link, done };
      changed = true;
    }
  }

  if (changed) write({ seen: [...seen], links: mem.links });
}

function newTask(item: AcademicItem, areaId: string): Task {
  return {
    id: taskId(item.uid),
    academicUid: item.uid,
    title: item.course ? `${item.title} — ${item.course}` : item.title,
    areaId,
    dueDate: item.date,
    dueTime: item.time,
    scope: "day",
    priority: 2,
    reminder: "none",
    repeat: "none",
    done: false,
    createdAt: Date.now(),
  };
}

/** On start, and whenever the deadlines, the report's ticks or the tasks change. */
export function startAcademicTasks() {
  onAcademicChange(sync);
  onDigestChange(sync);
  onDataChanged(sync);
  sync();
  if (digestState().key && navigator.onLine) loadAcademic().catch(() => undefined);
}
