// ---------------------------------------------------------------------------
// The red number on the app icon.
//
// Until now the only way to know how much was waiting today was to open the
// app. The Badging API puts the count on the icon itself — the same red dot
// every messaging app has — and it stays there after the app is closed.
//
// The count is what the home screen would show: today's open missions plus
// anything overdue.
//
// Keeping it right while the app is CLOSED is the hard part: the page is not
// running at midnight, so it cannot notice that tomorrow's missions just became
// today's. So the page also writes the count for each of the next two weeks
// into Cache Storage, and the service worker — which the OS does wake up now
// and then — reads today's number from there and sets it. Where the browser
// offers periodic background sync (Chrome on Android, installed), that happens
// on its own schedule; elsewhere the badge is refreshed every time the app or
// its service worker runs.
// ---------------------------------------------------------------------------
import { getState, onDataChanged } from "./store";
import { addDaysISO, todayISO } from "./util";

export const BADGE_CACHE = "maslul-badge";
export const BADGE_URL = "/__badge-schedule.json";

/** Open missions due on or before `iso` — for today, exactly the home screen's count. */
function countOn(iso: string): number {
  const { data } = getState();
  return data.tasks.filter((t) => !t.done && !!t.dueDate && t.dueDate <= iso).length;
}

export function badgeCount(): number {
  return countOn(todayISO());
}

type BadgeNavigator = Navigator & {
  setAppBadge?: (n?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
};

export function badgeSupported(): boolean {
  return typeof navigator !== "undefined" && "setAppBadge" in navigator;
}

async function applyBadge() {
  const nav = navigator as BadgeNavigator;
  if (!nav.setAppBadge) return;
  const n = badgeCount();
  try {
    if (n > 0) await nav.setAppBadge(n);
    else await nav.clearAppBadge?.();
  } catch {
    /* not installed, or no permission (iOS needs notifications allowed) */
  }
}

/** Two weeks of tomorrows, for the service worker to use while we sleep. */
async function writeSchedule() {
  if (typeof caches === "undefined") return;
  const today = todayISO();
  const schedule: Record<string, number> = {};
  for (let i = 0; i < 14; i++) {
    const iso = addDaysISO(today, i);
    schedule[iso] = countOn(iso);
  }
  try {
    const cache = await caches.open(BADGE_CACHE);
    await cache.put(
      BADGE_URL,
      new Response(JSON.stringify(schedule), {
        headers: { "content-type": "application/json" },
      }),
    );
  } catch {
    /* storage unavailable — the page-side badge still works */
  }
}

async function registerPeriodicSync() {
  try {
    const reg = await navigator.serviceWorker?.ready;
    const ps = (reg as unknown as { periodicSync?: { register: (t: string, o: object) => Promise<void> } })
      ?.periodicSync;
    if (!ps) return;
    // A hint, not a promise: the browser decides the real interval.
    await ps.register("maslul-badge", { minInterval: 6 * 60 * 60 * 1000 });
  } catch {
    /* permission not granted, or not installed — fine */
  }
}

let started = false;

export function startBadgeService() {
  if (started || typeof window === "undefined") return;
  started = true;

  const refresh = () => {
    void applyBadge();
    void writeSchedule();
  };
  refresh();
  void registerPeriodicSync();

  let timer: ReturnType<typeof setTimeout> | undefined;
  onDataChanged(() => {
    clearTimeout(timer);
    timer = setTimeout(refresh, 400);
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refresh();
  });

  // If the app is left open overnight, midnight changes what "today" means.
  const armMidnight = () => {
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5);
    setTimeout(() => {
      refresh();
      armMidnight();
    }, next.getTime() - now.getTime());
  };
  armMidnight();
}
