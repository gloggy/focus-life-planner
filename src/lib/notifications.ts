import { getState, onDataChanged } from "./store";
import { addDaysISO, relativeDay, reminderTimestamp, toISO, todayISO } from "./util";
import { nextBirthday, nextHebrewBirthday } from "./selectors";

// One scheduled notification, derived from a task, meeting, study item or a
// standalone תזכורת. (The user-facing type is `Reminder` in types.ts.)
interface Ping {
  key: string; // identity — changes when the time changes
  tag: string; // notification tag (dedupe / replace)
  at: number; // epoch ms
  title: string;
  body: string;
}

const TAG_PREFIX = "maslul:";
const FIRED_KEY = "maslul.firedReminders.v1";
const SCHEDULED_KEY = "maslul.scheduledTriggers.v1";
const MAX_SCHEDULED = 64;
const WINDOW_MS = 60 * 24 * 60 * 60_000; // schedule up to 60 days out
// Surface reminders missed while the app was closed, but only recent ones: at
// 48h you were being told about the day before yesterday as if it were now.
const CATCHUP_MS = 12 * 60 * 60_000;

export function notificationsSupported(): boolean {
  return typeof Notification !== "undefined";
}

export function permissionState(): NotificationPermission | "unsupported" {
  if (!notificationsSupported()) return "unsupported";
  return Notification.permission;
}

function supportsTriggers(): boolean {
  return (
    typeof window !== "undefined" &&
    "TimestampTrigger" in window &&
    "showTrigger" in Notification.prototype
  );
}

export async function requestPermission(): Promise<NotificationPermission> {
  if (!notificationsSupported()) return "denied";
  try {
    const res = await Notification.requestPermission();
    if (res === "granted") void applyReminders();
    return res;
  } catch {
    return Notification.permission;
  }
}

// ---- fired bookkeeping (prevents duplicate fallback fires) -----------------
function loadFired(): Set<string> {
  try {
    const raw = localStorage.getItem(FIRED_KEY);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

function saveFired(set: Set<string>) {
  try {
    localStorage.setItem(FIRED_KEY, JSON.stringify([...set].slice(-200)));
  } catch {
    /* ignore */
  }
}

function loadScheduled(): Record<string, number> {
  try {
    const raw = localStorage.getItem(SCHEDULED_KEY);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function saveScheduled(map: Record<string, number>) {
  try {
    localStorage.setItem(SCHEDULED_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

/** "היום 14:00" / "מחר" / "12 ביולי" — when the thing is actually due. */
function dueLabel(date?: string, time?: string): string {
  if (!date) return "";
  const when = date === todayISO() ? "היום" : relativeDay(date);
  return time ? `${when} ${time}` : when;
}

// ---- derive reminders from current data ------------------------------------
function computeReminders(): Ping[] {
  const { data } = getState();
  const now = Date.now();
  const out: Ping[] = [];

  for (const task of data.tasks) {
    if (task.done || task.reminder === "none") continue;
    const at = reminderTimestamp(task.reminder, task.dueDate, task.dueTime);
    if (at == null) continue;
    // A reminder that was already in the past when the task was written is not
    // a reminder — it fired the moment you saved (or never, depending on the
    // browser). Skip it rather than surprise you with either.
    if (at < task.createdAt) continue;
    out.push({
      key: `task:${task.id}:${at}`,
      tag: `${TAG_PREFIX}task:${task.id}`,
      at,
      // The title is what it is about; a tray full of "משימה" told you nothing.
      title: task.title,
      body: `משימה · ${dueLabel(task.dueDate, task.dueTime)}`,
    });
  }

  for (const m of data.meetings) {
    if (m.reminder === "none") continue;
    const at = reminderTimestamp(m.reminder, m.date, m.startTime);
    if (at == null) continue;
    const where = m.location ? ` · ${m.location}` : "";
    if (at < m.createdAt) continue;
    out.push({
      key: `meeting:${m.id}:${at}`,
      tag: `${TAG_PREFIX}meeting:${m.id}`,
      at,
      title: m.title,
      body: `${m.kind === "meeting" ? "פגישה" : "אירוע"} · ${dueLabel(m.date, m.startTime)}${where}`,
    });
  }

  // ---- ימי הולדת: 09:00 on the day, and on the days before if asked ----
  const today = toISO(new Date(now));
  for (const b of data.birthdays) {
    const occasions: Array<{ iso: string; hebrew: boolean }> = [
      { iso: nextBirthday(b, today), hebrew: false },
    ];
    const heb = nextHebrewBirthday(b, today);
    if (heb) occasions.push({ iso: heb, hebrew: true });

    for (const o of occasions) {
      const kind = o.hebrew ? "יום הולדת עברי" : "יום הולדת";
      const age = o.hebrew
        ? undefined
        : b.year && Number(o.iso.slice(0, 4)) - b.year;
      // The day itself, plus each "days before" the user picked.
      const offsets = [...(b.remind ? [0] : []), ...(b.remindBefore || [])];
      for (const before of offsets) {
        const day = addDaysISO(o.iso, -before);
        const at = new Date(`${day}T09:00:00`).getTime();
        if (Number.isNaN(at)) continue;
        out.push({
          key: `birthday:${b.id}:${o.hebrew ? "h" : "g"}:${before}:${at}`,
          tag: `${TAG_PREFIX}birthday:${b.id}:${o.hebrew ? "h" : "g"}:${before}`,
          at,
          title: `🎂 ${kind} ${b.name}`,
          body:
            before === 0
              ? age && age > 0 && age < 130
                ? `היום · גיל ${age}`
                : "היום"
              : before === 1
                ? "מחר — זמן למתנה 🎁"
                : `בעוד ${before} ימים`,
        });
      }
    }
  }


  return out
    .filter((r) => r.at <= now + WINDOW_MS)
    .sort((a, b) => a.at - b.at)
    .slice(0, MAX_SCHEDULED);
}

function notifOptions(r: Ping): NotificationOptions {
  return {
    body: r.body,
    tag: r.tag,
    icon: "/icons/icon-192.png",
    badge: "/icons/badge.png",
    dir: "rtl",
    lang: "he",
    data: { url: "/" },
    requireInteraction: false,
  };
}

async function getReg(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  try {
    return await navigator.serviceWorker.ready;
  } catch {
    return null;
  }
}

async function showNow(r: Ping) {
  const reg = await getReg();
  try {
    if (reg) await reg.showNotification(r.title, notifOptions(r));
    else new Notification(r.title, notifOptions(r));
  } catch (e) {
    console.warn("notification failed", e);
  }
}

function fireOnce(r: Ping) {
  const fired = loadFired();
  if (fired.has(r.key)) return;
  fired.add(r.key);
  saveFired(fired);
  void showNow(r);
}

let timers: ReturnType<typeof setTimeout>[] = [];

async function scheduleWithTriggers(reg: ServiceWorkerRegistration) {
  const now = Date.now();
  const future = computeReminders().filter((r) => r.at > now);
  const prevScheduled = loadScheduled();

  // A Notification exposes no fired/pending flag, so we reconcile using the
  // fire times we recorded: a tracked trigger still in the future is pending
  // (close it — we re-create it below, or it was deleted and should vanish);
  // one whose time has passed already fired into the tray, so leave it.
  try {
    const existing = await reg.getNotifications({ includeTriggered: true });
    for (const n of existing) {
      if (!n.tag) continue;
      const at = prevScheduled[n.tag];
      if (at != null && at > now) n.close();
    }
  } catch {
    /* getNotifications may be unavailable */
  }

  const nextScheduled: Record<string, number> = {};
  for (const r of future) {
    try {
      await reg.showNotification(r.title, {
        ...notifOptions(r),
        showTrigger: new TimestampTrigger(r.at),
      } as NotificationOptions);
      nextScheduled[r.tag] = r.at;
    } catch (e) {
      console.warn("schedule trigger failed", e);
    }
  }
  saveScheduled(nextScheduled);
}

function scheduleWithTimers() {
  timers.forEach(clearTimeout);
  timers = [];
  const now = Date.now();
  for (const r of computeReminders()) {
    const delay = r.at - now;
    if (delay <= 0 || delay > 24 * 60 * 60_000) continue; // >24h handled by the loop
    timers.push(setTimeout(() => fireOnce(r), delay));
  }
}

/**
 * Fallback delivery (browsers without the Triggers API, e.g. iOS): fire what
 * came due while the app was closed. The persisted fired-set keeps it to once
 * per reminder, bounded to CATCHUP_MS so a fresh install never replays history.
 */
function checkDue() {
  const now = Date.now();
  for (const r of computeReminders()) {
    if (r.at <= now && r.at > now - CATCHUP_MS) fireOnce(r);
  }
}

let loopStarted = false;


/** The in-app switch. Granting the browser permission is not a one-way door. */
export function remindersOn(): boolean {
  return getState().settings.remindersEnabled !== false;
}

/**
 * Drop everything already handed to the OS. Scheduled triggers live in the
 * browser, not in this tab, so turning reminders off has to actively withdraw
 * them — otherwise they still fire days later.
 */
export async function cancelAllReminders() {
  timers.forEach(clearTimeout);
  timers = [];
  const reg = await getReg();
  if (reg) {
    try {
      const existing = await reg.getNotifications({ includeTriggered: true });
      const scheduled = loadScheduled();
      for (const n of existing) {
        if (n.tag && (n.tag.startsWith(TAG_PREFIX) || scheduled[n.tag] != null)) n.close();
      }
    } catch {
      /* getNotifications may be unavailable */
    }
  }
  saveScheduled({});
}

/** Re-sync reminders. Call whenever the underlying items change. */
export async function applyReminders() {
  if (permissionState() !== "granted") return;
  if (!remindersOn()) {
    await cancelAllReminders();
    return;
  }
  const reg = await getReg();
  if (supportsTriggers() && reg) {
    await scheduleWithTriggers(reg);
  } else {
    checkDue();
    scheduleWithTimers();
  }
}

export function startReminderService() {
  if (loopStarted) return;
  loopStarted = true;
  void applyReminders();

  // Every write re-syncs, coalesced: ticking off five tasks is one re-sync,
  // and the reminders of the ones you finished are withdrawn straight away.
  let syncTimer: ReturnType<typeof setTimeout> | undefined;
  onDataChanged(() => {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => void applyReminders(), 500);
  });
  setInterval(() => {
    if (permissionState() !== "granted" || !remindersOn()) return;
    if (supportsTriggers()) return; // the OS handles it
    checkDue();
    scheduleWithTimers();
  }, 30_000);

  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") void applyReminders();
    });
  }
}

export async function sendTestNotification() {
  const reg = await getReg();
  const opts: NotificationOptions = {
    body: "התזכורות פועלות. כאן יופיעו המשימות והפגישות שלך.",
    icon: "/icons/icon-192.png",
    badge: "/icons/badge.png",
    dir: "rtl",
    lang: "he",
    tag: `${TAG_PREFIX}test`,
  };
  try {
    if (reg) await reg.showNotification("פוקוס", opts);
    else new Notification("פוקוס", opts);
  } catch (e) {
    console.warn("test notification failed", e);
  }
}
