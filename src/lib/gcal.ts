// ---------------------------------------------------------------------------
// 📅 יומן גוגל — both directions, through /api/gcal, with no Google login.
//
// Google → פוקוס: the user pastes each calendar's "secret address in iCal
// format" once. The server reads them (the browser can't: no CORS) and answers
// with the events, recurring ones expanded; the last answer is cached here so
// לו״ז still shows them offline.
//
// פוקוס → Google: a feed key made on this phone. Every change pushes a snapshot
// of what has a date — missions, events, classes, deadlines — and Google reads
// it back from two addresses the user subscribes to: לימודים and everything else.
//
// Addresses, the key and the cache live in their own localStorage entry, outside
// the app data, so they never travel in a backup file.
// ---------------------------------------------------------------------------
import { getState, onDataChanged } from "./store";
import { classesForDate } from "./selectors";
import { academicDoneText, academicSnapshot, digestState, isDigestDone, onAcademicChange } from "./digest";
import { addDaysISO, todayISO } from "./util";
import type { AppData } from "./types";

const STORE = "maslul.gcal.v1";

export interface GoogleCalendar {
  id: string;
  /** What it is called here ("לימודים", "אישי") — Google's own name is often an email. */
  name: string;
  url: string;
  color: string;
}

export interface GoogleEvent {
  id: string;
  title: string;
  date: string;
  time?: string;
  endTime?: string;
  /** Multi-day all-day events: the last day, inclusive. */
  endDate?: string;
  allDay: boolean;
  location?: string;
  note?: string;
  /** Which of the connected calendars. */
  calId: string;
}

interface Stored {
  calendars: GoogleCalendar[];
  /** The פוקוס → Google feed key; absent until switched on. */
  feedKey?: string;
  events: GoogleEvent[];
  /** Per calendar: what went wrong on the last read. */
  errors: Record<string, string>;
  fetchedAt?: number;
  pushedAt?: number;
}

const listeners = new Set<() => void>();
let snap: Stored = load();

function load(): Stored {
  const empty: Stored = { calendars: [], events: [], errors: {} };
  try {
    const raw = localStorage.getItem(STORE);
    return raw ? { ...empty, ...(JSON.parse(raw) as Stored) } : empty;
  } catch {
    return empty;
  }
}

function save(next: Stored) {
  snap = next;
  try {
    localStorage.setItem(STORE, JSON.stringify(next));
  } catch {
    /* private mode — works for this session only */
  }
  for (const l of listeners) l();
}

export function gcalState(): Stored {
  return snap;
}

export function onGcalChange(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

// ---- Google → פוקוס ----------------------------------------------------------------

/** Google's secret iCal address — the only kind the server accepts. */
export const GOOGLE_ICAL =
  /^https:\/\/calendar\.google\.com\/calendar\/ical\/[^/?#]+\/[^/?#]+\/basic\.ics$/;

/** The events on one day, all-day ones first, then by time. */
export function googleOn(iso: string): GoogleEvent[] {
  if (!snap.calendars.length) return [];
  return snap.events
    .filter((e) => (e.endDate ? e.date <= iso && iso <= e.endDate : e.date === iso))
    .sort((a, b) => (a.allDay === b.allDay ? (a.time ?? "").localeCompare(b.time ?? "") : a.allDay ? -1 : 1));
}

export function calendarOf(e: GoogleEvent): GoogleCalendar | undefined {
  return snap.calendars.find((c) => c.id === e.calId);
}

let inflight: Promise<string | null> | null = null;

/** Read every connected calendar now. Resolves to an error message, or null. */
export function refreshGoogle(): Promise<string | null> {
  if (inflight) return inflight;
  const cals = snap.calendars;
  if (!cals.length) return Promise.resolve(null);
  inflight = (async () => {
    try {
      const today = todayISO();
      const res = await fetch("/api/gcal?events=1", {
        method: "POST",
        headers: { "content-type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          urls: cals.map((c) => c.url),
          from: addDaysISO(today, -45),
          to: addDaysISO(today, 180),
        }),
      });
      if (!res.ok) return "השרת לא זמין";
      const body = (await res.json()) as {
        calendars: Array<{ name?: string; events?: Omit<GoogleEvent, "calId">[]; error?: string }>;
      };
      const events: GoogleEvent[] = [];
      const errors: Record<string, string> = {};
      // The answer is in the order the addresses were sent; a calendar that
      // failed this time keeps its last good events instead of emptying out.
      body.calendars.forEach((c, i) => {
        const cal = cals[i];
        if (!cal) return;
        if (c.error || !c.events) {
          errors[cal.id] = c.error ?? "שגיאה";
          events.push(...snap.events.filter((e) => e.calId === cal.id));
        } else {
          events.push(...c.events.map((e) => ({ ...e, calId: cal.id })));
        }
      });
      save({ ...snap, events, errors, fetchedAt: Date.now() });
      const failed = Object.keys(errors).length;
      return failed ? `${failed} יומנים לא נקראו` : null;
    } catch {
      return "אין חיבור לאינטרנט";
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** Fresh enough for a screen that just opened? */
export function refreshGoogleIfStale(maxAgeMs = 10 * 60_000) {
  if (snap.calendars.length && navigator.onLine && Date.now() - (snap.fetchedAt ?? 0) > maxAgeMs) {
    void refreshGoogle();
  }
}

export async function addGoogleCalendar(cal: Omit<GoogleCalendar, "id">): Promise<string | null> {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  save({ ...snap, calendars: [...snap.calendars, { ...cal, url: cal.url.trim(), id }] });
  const err = await refreshGoogle();
  if (snap.errors[id]) {
    // Never keep an address that does not read — it would fail every morning.
    const msg = snap.errors[id];
    removeGoogleCalendar(id);
    return msg;
  }
  return err;
}

export function updateGoogleCalendar(id: string, patch: Partial<Pick<GoogleCalendar, "name" | "color">>) {
  save({ ...snap, calendars: snap.calendars.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
}

export function removeGoogleCalendar(id: string) {
  const errors = { ...snap.errors };
  delete errors[id];
  save({
    ...snap,
    calendars: snap.calendars.filter((c) => c.id !== id),
    events: snap.events.filter((e) => e.calId !== id),
    errors,
  });
}

// ---- פוקוס → Google ----------------------------------------------------------------

type FeedCal = "study" | "life";

interface FeedItem {
  uid: string;
  title: string;
  date: string;
  time?: string;
  minutes?: number;
  cal: FeedCal;
  note?: string;
}

/** A list belongs to the לימודים calendar when its name says so. */
const isStudy = (name?: string) => !!name && /לימוד|קורס|אוניברסיט|סמסטר|study/i.test(name);

function minutesBetween(a: string, b?: string): number | undefined {
  if (!b) return undefined;
  const [ah, am] = a.split(":").map(Number);
  const [bh, bm] = b.split(":").map(Number);
  const n = bh * 60 + bm - (ah * 60 + am);
  return n > 0 ? n : undefined;
}

/** Everything with a date, from a week back to four months ahead. */
export function feedItems(data: AppData): FeedItem[] {
  const today = todayISO();
  const from = addDaysISO(today, -7);
  const to = addDaysISO(today, 120);
  const area = (id?: string) => data.areas.find((a) => a.id === id);
  const out: FeedItem[] = [];

  for (const t of data.tasks) {
    if (t.done || !t.dueDate || t.dueDate < from || t.dueDate > to) continue;
    const a = area(t.areaId);
    out.push({
      uid: `task-${t.id}`,
      title: `✅ ${t.title}`,
      date: t.dueDate,
      time: t.dueTime,
      minutes: t.estMinutes,
      cal: isStudy(a?.name) ? "study" : "life",
      note: [a ? `${a.icon} ${a.name}` : "משימה מפוקוס", t.notes].filter(Boolean).join("\n"),
    });
  }

  for (const m of data.meetings) {
    if (m.date < from || m.date > to) continue;
    const a = area(m.areaId);
    out.push({
      uid: `meeting-${m.id}`,
      title: m.title,
      date: m.date,
      time: m.startTime || undefined,
      minutes: m.startTime ? minutesBetween(m.startTime, m.endTime) ?? 60 : undefined,
      cal: isStudy(a?.name) ? "study" : "life",
      note: [a ? `${a.icon} ${a.name}` : undefined, m.location && `📍 ${m.location}`, m.notes]
        .filter(Boolean)
        .join("\n") || undefined,
    });
  }

  // מערכת השעות repeats every week of the term — the study calendar needs each one.
  const { settings } = getState();
  if (!settings.hideClasses) {
    for (let iso = today; iso <= to; iso = addDaysISO(iso, 1)) {
      for (const c of classesForDate(data, settings, iso)) {
        out.push({
          uid: `class-${c.id}-${iso}`,
          title: `🎓 ${c.title}`,
          date: iso,
          time: c.start,
          minutes: minutesBetween(c.start, c.end),
          cal: "study",
          note: [c.location && `📍 ${c.location}`, c.teacher].filter(Boolean).join("\n") || undefined,
        });
      }
    }
  }

  // 🎓 הגשות ומבחנים from the lemida calendar — only on the phone that has the report key.
  const acad = digestState().key ? academicSnapshot() : null;
  for (const i of acad?.items ?? []) {
    if (i.date < from || i.date > to || isDigestDone(academicDoneText(i))) continue;
    out.push({
      uid: `acad-${i.uid.replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 80) || i.date}`,
      title: `📌 ${i.course ? `${i.course}: ` : ""}${i.title}`,
      date: i.date,
      // A deadline at 23:59 is a deadline on that day, not a 1-minute event at midnight.
      time: i.time && i.time !== "23:59" ? i.time : undefined,
      cal: "study",
      note: i.note,
    });
  }
  return out;
}

function randomKey(): string {
  const b = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** The address Google subscribes to. */
export function feedUrl(cal: FeedCal): string | null {
  if (!snap.feedKey) return null;
  return `${location.origin}/api/gcal?feed=${snap.feedKey}&cal=${cal}`;
}

export async function pushFeed(): Promise<boolean> {
  const key = snap.feedKey;
  if (!key) return false;
  try {
    const res = await fetch("/api/gcal?feed=1", {
      method: "POST",
      headers: { "content-type": "application/json", "x-feed-key": key },
      body: JSON.stringify({ items: feedItems(getState().data) }),
    });
    if (!res.ok) return false;
    save({ ...snap, pushedAt: Date.now() });
    return true;
  } catch {
    return false;
  }
}

export async function enableFeed(): Promise<boolean> {
  if (!snap.feedKey) save({ ...snap, feedKey: randomKey() });
  return pushFeed();
}

export function disableFeed() {
  const key = snap.feedKey;
  save({ ...snap, feedKey: undefined, pushedAt: undefined });
  // Empty what Google reads, so the subscribed calendars go blank rather than freeze.
  if (key) {
    void fetch("/api/gcal?feed=1", {
      method: "POST",
      headers: { "content-type": "application/json", "x-feed-key": key },
      body: JSON.stringify({ items: [] }),
    }).catch(() => undefined);
  }
}

// ---- service -------------------------------------------------------------------------

let pushTimer: ReturnType<typeof setTimeout> | undefined;

function schedulePush() {
  if (!snap.feedKey) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => void pushFeed(), 4000);
}

export function startGoogleCalendar() {
  refreshGoogleIfStale(0);
  // A day turning over changes the window, so push once on every open too.
  if (snap.feedKey && navigator.onLine) void pushFeed();
  onDataChanged(schedulePush);
  onAcademicChange(schedulePush);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    refreshGoogleIfStale();
    if (snap.feedKey && Date.now() - (snap.pushedAt ?? 0) > 60 * 60_000) void pushFeed();
  });
}
