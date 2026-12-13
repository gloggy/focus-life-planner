// ---------------------------------------------------------------------------
// /api/gcal — יומן גוגל ⇄ פוקוס, with no Google login and no OAuth app.
//
// Google → פוקוס
//   Every Google calendar has a "secret address in iCal format". The phone keeps
//   those addresses and sends them here, because the browser cannot read them
//   itself (Google answers without CORS headers). Nothing is stored:
//   • POST ?events=1  {urls[], from, to}  → each calendar's events in [from, to],
//                                           recurring ones expanded, Israel time.
//
// פוקוס → Google
//   Google can subscribe to a calendar "from URL". The phone pushes a snapshot of
//   its dated missions and deadlines; Google then reads it as an ordinary feed.
//   A feed key (random, made on the phone) is both the address and the lock —
//   the same scheme as /api/digest: id and AES key are derived from it, only
//   ciphertext is stored, and the key itself is never kept.
//   • POST ?feed=1   X-Feed-Key + {items[]}   → encrypt and store
//   • GET  ?feed=<key>&cal=study|life|all    → text/calendar
// ---------------------------------------------------------------------------
import { get, put } from "@vercel/blob";

const KEY_RE = /^[A-Za-z0-9_-]{24,128}$/;
const GOOGLE_ICAL = /^https:\/\/calendar\.google\.com\/calendar\/ical\/[^/?#]+\/[^/?#]+\/basic\.ics$/;
const MAX_URLS = 8;
const MAX_BYTES = 400 * 1024;
const IL_TZ = "Asia/Jerusalem";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

// ---- time -------------------------------------------------------------------------

/** A wall-clock moment in some time zone, or a bare date. */
interface Wall {
  y: number;
  m: number; // 1-12
  d: number;
  h?: number;
  mi?: number;
}

const pad = (n: number) => String(n).padStart(2, "0");
const isoOf = (w: Wall) => `${w.y}-${pad(w.m)}-${pad(w.d)}`;

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string): Intl.DateTimeFormat {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    fmtCache.set(tz, f);
  }
  return f;
}

function validTz(tz: string | undefined): string {
  if (!tz) return IL_TZ;
  try {
    fmt(tz);
    return tz;
  } catch {
    return IL_TZ;
  }
}

/** The wall clock in `tz` at a UTC instant. */
function wallAt(ms: number, tz: string): Wall {
  const p = Object.fromEntries(fmt(tz).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, mi: +p.minute };
}

/** The UTC instant of a wall clock in `tz` (two passes settle DST edges). */
function utcOf(w: Wall, tz: string): number {
  const naive = Date.UTC(w.y, w.m - 1, w.d, w.h ?? 0, w.mi ?? 0);
  let guess = naive;
  for (let i = 0; i < 2; i++) {
    const seen = wallAt(guess, tz);
    const seenMs = Date.UTC(seen.y, seen.m - 1, seen.d, seen.h ?? 0, seen.mi ?? 0);
    guess += naive - seenMs;
  }
  return guess;
}

/** Calendar arithmetic on a wall date (time of day kept). */
function addDaysWall(w: Wall, n: number): Wall {
  const t = new Date(Date.UTC(w.y, w.m - 1, w.d + n));
  return { ...w, y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

const dow = (w: Wall) => new Date(Date.UTC(w.y, w.m - 1, w.d)).getUTCDay();
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const dayNum = (w: Wall) => Math.floor(Date.UTC(w.y, w.m - 1, w.d) / 86_400_000);

// ---- iCal parsing -------------------------------------------------------------------

interface Prop {
  name: string;
  params: Record<string, string>;
  value: string;
}

function parseProps(block: string): Prop[] {
  const out: Prop[] = [];
  for (const line of block.split(/\r?\n/)) {
    const colon = line.search(/:(?=(?:[^"]*"[^"]*")*[^"]*$)/);
    if (colon < 0) continue;
    const [name, ...params] = line.slice(0, colon).split(";");
    const p: Record<string, string> = {};
    for (const kv of params) {
      const eq = kv.indexOf("=");
      if (eq > 0) p[kv.slice(0, eq).toUpperCase()] = kv.slice(eq + 1).replace(/^"|"$/g, "");
    }
    out.push({ name: name.toUpperCase(), params: p, value: line.slice(colon + 1) });
  }
  return out;
}

function unescapeText(s: string): string {
  return s
    .replace(/\\n/gi, "\n")
    .replace(/\\([,;\\])/g, "$1")
    .trim();
}

/** A DTSTART-like value → its wall clock and zone ("UTC" for …Z). */
function readTime(p: Prop): { wall: Wall; tz: string; allDay: boolean } | null {
  const m = p.value.trim().match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z?))?$/);
  if (!m) return null;
  const [, y, mo, d, h, mi, , z] = m;
  if (h === undefined) return { wall: { y: +y, m: +mo, d: +d }, tz: IL_TZ, allDay: true };
  const tz = z ? "UTC" : validTz(p.params.TZID);
  return { wall: { y: +y, m: +mo, d: +d, h: +h, mi: +mi }, tz, allDay: false };
}

/** A comparable key for one occurrence: UTC ms for timed, the day number for all-day. */
function occKey(wall: Wall, tz: string, allDay: boolean): number {
  return allDay ? dayNum(wall) : utcOf(wall, tz);
}

interface VEvent {
  uid: string;
  title: string;
  location?: string;
  description?: string;
  status?: string;
  start: { wall: Wall; tz: string; allDay: boolean };
  /** ms for timed events, whole days for all-day ones. */
  length: number;
  rrule?: Record<string, string>;
  exdates: Set<number>;
  rdates: Array<{ wall: Wall; tz: string }>;
  recurrenceId?: number;
}

function parseDuration(v: string): number {
  const m = v.match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if (!m) return 0;
  const [, sign, w, d, h, mi, s] = m;
  const ms = (((+(w ?? 0) * 7 + +(d ?? 0)) * 24 + +(h ?? 0)) * 60 + +(mi ?? 0)) * 60_000 + +(s ?? 0) * 1000;
  return sign === "-" ? -ms : ms;
}

function parseCalendar(text: string): { name?: string; events: VEvent[] } {
  const unfolded = text.replace(/\r?\n[ \t]/g, "");
  const head = unfolded.split("BEGIN:VEVENT")[0];
  const nameProp = parseProps(head).find((p) => p.name === "X-WR-CALNAME");
  const events: VEvent[] = [];
  for (const chunk of unfolded.split("BEGIN:VEVENT").slice(1)) {
    const block = chunk.split("END:VEVENT")[0];
    // An alarm inside an event has its own DESCRIPTION — leave it out.
    const props = parseProps(block.replace(/BEGIN:VALARM[\s\S]*?END:VALARM/g, ""));
    const one = (n: string) => props.find((p) => p.name === n);
    const dtstart = one("DTSTART");
    const start = dtstart && readTime(dtstart);
    const uid = one("UID")?.value.trim();
    if (!start || !uid) continue;

    let length = start.allDay ? 1 : 0;
    const dtend = one("DTEND");
    const end = dtend && readTime(dtend);
    const dur = one("DURATION");
    if (end) {
      length = start.allDay
        ? Math.max(1, dayNum(end.wall) - dayNum(start.wall))
        : utcOf(end.wall, end.tz) - utcOf(start.wall, start.tz);
    } else if (dur) {
      const ms = parseDuration(dur.value.trim());
      length = start.allDay ? Math.max(1, Math.round(ms / 86_400_000)) : ms;
    }

    const exdates = new Set<number>();
    const rdates: Array<{ wall: Wall; tz: string }> = [];
    for (const p of props) {
      if (p.name !== "EXDATE" && p.name !== "RDATE") continue;
      for (const v of p.value.split(",")) {
        const t = readTime({ ...p, value: v });
        if (!t) continue;
        if (p.name === "EXDATE") exdates.add(occKey(t.wall, t.tz, start.allDay));
        else rdates.push({ wall: t.wall, tz: t.tz });
      }
    }

    const rr = one("RRULE");
    const rid = one("RECURRENCE-ID");
    const ridTime = rid && readTime(rid);
    events.push({
      uid,
      title: unescapeText(one("SUMMARY")?.value ?? "") || "(ללא כותרת)",
      location: one("LOCATION") ? unescapeText(one("LOCATION")!.value) || undefined : undefined,
      description: one("DESCRIPTION")
        ? unescapeText(one("DESCRIPTION")!.value).slice(0, 600) || undefined
        : undefined,
      status: one("STATUS")?.value.trim().toUpperCase(),
      start,
      length,
      rrule: rr
        ? Object.fromEntries(
            rr.value.split(";").map((kv) => {
              const [k, v] = kv.split("=");
              return [k.toUpperCase(), (v ?? "").toUpperCase()];
            }),
          )
        : undefined,
      exdates,
      rdates,
      recurrenceId: ridTime ? occKey(ridTime.wall, ridTime.tz, start.allDay) : undefined,
    });
  }
  return { name: nameProp ? unescapeText(nameProp.value) : undefined, events };
}

// ---- recurrence ---------------------------------------------------------------------

const DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

/**
 * The start of every occurrence of `ev` up to `untilDay` (a day number), in the
 * event's own wall clock — RFC 5545's common cases: DAILY / WEEKLY (BYDAY) /
 * MONTHLY (BYMONTHDAY or BYDAY like 2TU, -1FR) / YEARLY, with INTERVAL, COUNT
 * and UNTIL. Anything rarer falls back to its first occurrence only.
 */
function occurrences(ev: VEvent, untilDay: number): Wall[] {
  const s = ev.start.wall;
  const r = ev.rrule;
  if (!r) return [s];
  const interval = Math.max(1, Number(r.INTERVAL) || 1);
  const count = r.COUNT ? Number(r.COUNT) : Infinity;
  let untilKey = Infinity;
  if (r.UNTIL) {
    const u = readTime({ name: "UNTIL", params: {}, value: r.UNTIL });
    if (u) {
      untilKey = ev.start.allDay
        ? dayNum(u.wall)
        : u.allDay
          ? utcOf({ ...u.wall, h: 23, mi: 59 }, ev.start.tz)
          : utcOf(u.wall, u.tz);
    }
  }
  const out: Wall[] = [];
  const startKey = occKey(s, ev.start.tz, ev.start.allDay);
  const accept = (w: Wall): boolean => {
    // false = stop generating
    const k = occKey(w, ev.start.tz, ev.start.allDay);
    if (k < startKey) return true;
    if (k > untilKey || out.length >= count || dayNum(w) > untilDay) return false;
    out.push(w);
    return true;
  };
  const byday = (r.BYDAY ?? "").split(",").filter(Boolean);
  const LIMIT = 4000;

  switch (r.FREQ) {
    case "DAILY": {
      for (let i = 0, w = s; i < LIMIT; i++, w = addDaysWall(w, interval)) if (!accept(w)) break;
      break;
    }
    case "WEEKLY": {
      const want = byday.length
        ? byday.map((d) => DAYS.indexOf(d.slice(-2))).filter((x) => x >= 0).sort((a, b) => a - b)
        : [dow(s)];
      const wkst = DAYS.indexOf(r.WKST || "MO");
      // The first day of the week the event starts in.
      let weekStart = addDaysWall(s, -((dow(s) - (wkst < 0 ? 1 : wkst) + 7) % 7));
      outer: for (let i = 0; i < LIMIT; i++, weekStart = addDaysWall(weekStart, 7 * interval)) {
        const days = want
          .map((d) => addDaysWall(weekStart, (d - dow(weekStart) + 7) % 7))
          .sort((a, b) => dayNum(a) - dayNum(b));
        for (const w of days) if (!accept(w)) break outer;
      }
      break;
    }
    case "MONTHLY": {
      const bymd = (r.BYMONTHDAY ?? "").split(",").filter(Boolean).map(Number);
      outer: for (let i = 0; i < LIMIT; i++) {
        const total = s.m - 1 + i * interval;
        const y = s.y + Math.floor(total / 12);
        const m = (total % 12) + 1;
        const n = daysIn(y, m);
        const days: number[] = [];
        if (byday.length) {
          for (const spec of byday) {
            const mm = spec.match(/^([+-]?\d+)?([A-Z]{2})$/);
            if (!mm) continue;
            const wd = DAYS.indexOf(mm[2]);
            const all: number[] = [];
            for (let d = 1; d <= n; d++) if (dow({ y, m, d }) === wd) all.push(d);
            const ord = mm[1] ? Number(mm[1]) : 0;
            if (!ord) days.push(...all);
            else {
              const pick = ord > 0 ? all[ord - 1] : all[all.length + ord];
              if (pick) days.push(pick);
            }
          }
        } else {
          for (const md of bymd.length ? bymd : [s.d]) {
            const d = md < 0 ? n + md + 1 : md;
            if (d >= 1 && d <= n) days.push(d);
          }
        }
        for (const d of [...new Set(days)].sort((a, b) => a - b)) {
          if (!accept({ ...s, y, m, d })) break outer;
        }
      }
      break;
    }
    case "YEARLY": {
      for (let i = 0; i < 200; i++) {
        const y = s.y + i * interval;
        if (s.m === 2 && s.d === 29 && daysIn(y, 2) < 29) continue;
        if (!accept({ ...s, y })) break;
      }
      break;
    }
    default:
      out.push(s);
  }
  return out;
}

// ---- events for the phone ---------------------------------------------------------------

interface OutEvent {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD, Israel
  time?: string; // HH:MM, Israel
  endTime?: string;
  /** All-day events that run several days: the last day (inclusive). */
  endDate?: string;
  allDay: boolean;
  location?: string;
  note?: string;
}

function instancesOf(cal: VEvent[], from: string, to: string): OutEvent[] {
  const fromDay = dayNum(parseIsoWall(from));
  const toDay = dayNum(parseIsoWall(to));
  const overrides = new Map<string, VEvent[]>();
  for (const e of cal) {
    if (e.recurrenceId === undefined) continue;
    overrides.set(e.uid, [...(overrides.get(e.uid) ?? []), e]);
  }

  const out: OutEvent[] = [];
  const emit = (e: VEvent, wall: Wall, tz: string) => {
    if (e.status === "CANCELLED") return;
    let o: OutEvent;
    if (e.start.allDay) {
      const last = addDaysWall(wall, Math.max(1, e.length) - 1);
      if (dayNum(last) < fromDay || dayNum(wall) > toDay) return;
      o = {
        id: `${e.uid}#${isoOf(wall)}`,
        title: e.title,
        date: isoOf(wall),
        endDate: e.length > 1 ? isoOf(last) : undefined,
        allDay: true,
      };
    } else {
      const at = utcOf(wall, tz);
      const here = wallAt(at, IL_TZ);
      const day = dayNum(here);
      if (day < fromDay || day > toDay) return;
      const endHere = wallAt(at + Math.max(0, e.length), IL_TZ);
      o = {
        id: `${e.uid}#${at}`,
        title: e.title,
        date: isoOf(here),
        time: `${pad(here.h!)}:${pad(here.mi!)}`,
        endTime: e.length > 0 && dayNum(endHere) === day ? `${pad(endHere.h!)}:${pad(endHere.mi!)}` : undefined,
        allDay: false,
      };
    }
    if (e.location) o.location = e.location;
    if (e.description) o.note = e.description;
    out.push(o);
  };

  for (const e of cal) {
    if (e.recurrenceId !== undefined) {
      emit(e, e.start.wall, e.start.tz);
      continue;
    }
    const moved = new Set((overrides.get(e.uid) ?? []).map((o) => o.recurrenceId!));
    const walls = [...occurrences(e, toDay + 1), ...e.rdates.map((r) => r.wall)];
    for (const w of walls) {
      const k = occKey(w, e.start.tz, e.start.allDay);
      if (e.exdates.has(k) || moved.has(k)) continue;
      emit(e, w, e.start.tz);
    }
  }
  return out.sort((a, b) => (a.date + (a.time ?? "")).localeCompare(b.date + (b.time ?? "")));
}

function parseIsoWall(iso: string): Wall {
  const [y, m, d] = iso.split("-").map(Number);
  return { y, m, d };
}

async function readGoogle(url: string, from: string, to: string) {
  try {
    const res = await fetch(url, { headers: { accept: "text/calendar" }, redirect: "follow" });
    if (res.status === 404) return { error: "הכתובת לא נמצאה — אולי אופסה בהגדרות של גוגל" };
    if (!res.ok) return { error: `גוגל ענה ${res.status}` };
    const text = await res.text();
    if (!text.includes("BEGIN:VCALENDAR")) return { error: "זו לא כתובת של יומן" };
    const cal = parseCalendar(text);
    return { name: cal.name, events: instancesOf(cal.events, from, to) };
  } catch {
    return { error: "לא הצלחתי להגיע לגוגל" };
  }
}

// ---- the feed Google subscribes to ------------------------------------------------------

type FeedCal = "study" | "life";

interface FeedItem {
  uid: string;
  title: string;
  date: string;
  time?: string;
  minutes?: number;
  cal: FeedCal;
  /** What it is, for the description: the list, the course, the kind. */
  note?: string;
}

const enc = new TextEncoder();
const feedPath = (id: string) => `gcal-feed/${id}.json`;

async function sha256(text: string): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(text)));
}

const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");

function b64(b: Uint8Array): string {
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s);
}

function fromB64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function derive(key: string) {
  const id = hex(await sha256(`maslul:gcal:id:${key}`));
  const aes = await crypto.subtle.importKey(
    "raw",
    await sha256(`maslul:gcal:key:${key}`),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
  return { id, aes };
}

async function loadFeed(key: string): Promise<{ items: FeedItem[]; updatedAt?: number } | null> {
  const { id, aes } = await derive(key);
  try {
    const found = await get(feedPath(id), { access: "private", useCache: false });
    if (!found || found.statusCode !== 200) return null;
    const env = JSON.parse(await new Response(found.stream).text()) as { iv: string; data: string };
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromB64(env.iv) },
      aes,
      fromB64(env.data),
    );
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    return null;
  }
}

function validFeed(v: unknown): FeedItem[] | null {
  if (!Array.isArray(v) || v.length > 2000) return null;
  const out: FeedItem[] = [];
  for (const x of v) {
    if (!x || typeof x !== "object") return null;
    const i = x as Record<string, unknown>;
    if (typeof i.uid !== "string" || typeof i.title !== "string") return null;
    if (typeof i.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(i.date)) return null;
    out.push({
      uid: i.uid.slice(0, 120),
      title: i.title.slice(0, 300),
      date: i.date,
      time: typeof i.time === "string" && /^\d{2}:\d{2}$/.test(i.time) ? i.time : undefined,
      minutes: typeof i.minutes === "number" && i.minutes > 0 ? Math.min(i.minutes, 720) : undefined,
      cal: i.cal === "study" ? "study" : "life",
      note: typeof i.note === "string" ? i.note.slice(0, 500) : undefined,
    });
  }
  return out;
}

function escapeText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** RFC 5545 lines are at most 75 octets — Hebrew is two bytes a letter. */
function fold(line: string): string {
  const parts: string[] = [];
  let cur = "";
  let bytes = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (bytes + b > (parts.length ? 74 : 75)) {
      parts.push(cur);
      cur = "";
      bytes = 0;
    }
    cur += ch;
    bytes += b;
  }
  parts.push(cur);
  return parts.join("\r\n ");
}

const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const compact = (iso: string) => iso.replace(/-/g, "");

const CAL_NAME: Record<FeedCal | "all", string> = {
  study: "פוקוס · לימודים",
  life: "פוקוס · משימות",
  all: "פוקוס",
};

function renderFeed(items: FeedItem[], which: FeedCal | "all", updatedAt?: number): string {
  const now = stamp(updatedAt ?? Date.now());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Focus//Maslul//HE",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(CAL_NAME[which])}`,
    `X-WR-TIMEZONE:${IL_TZ}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
  ];
  for (const i of items) {
    if (which !== "all" && i.cal !== which) continue;
    lines.push("BEGIN:VEVENT", `UID:${i.uid}@maslul`, `DTSTAMP:${now}`);
    if (i.time) {
      const [h, mi] = i.time.split(":").map(Number);
      const at = utcOf({ ...parseIsoWall(i.date), h, mi }, IL_TZ);
      lines.push(`DTSTART:${stamp(at)}`, `DTEND:${stamp(at + (i.minutes ?? 30) * 60_000)}`);
    } else {
      const next = isoOf(addDaysWall(parseIsoWall(i.date), 1));
      lines.push(`DTSTART;VALUE=DATE:${compact(i.date)}`, `DTEND;VALUE=DATE:${compact(next)}`);
    }
    lines.push(`SUMMARY:${escapeText(i.title)}`);
    if (i.note) lines.push(`DESCRIPTION:${escapeText(i.note)}`);
    // A mission is a reminder of work, not time the calendar should call busy.
    lines.push("TRANSP:TRANSPARENT", "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

// ---- handlers -----------------------------------------------------------------------------

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const key = url.searchParams.get("feed") ?? "";
  if (!KEY_RE.test(key)) return json({ error: "bad feed key" }, 400);
  const cal = url.searchParams.get("cal");
  const which: FeedCal | "all" = cal === "study" || cal === "life" ? cal : "all";
  const feed = await loadFeed(key);
  // An unknown key still answers with an empty calendar: Google drops a
  // subscription that errors, and the phone may simply not have pushed yet.
  const body = renderFeed(feed?.items ?? [], which, feed?.updatedAt);
  return new Response(body, {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "cache-control": "no-store",
      "content-disposition": `inline; filename="focus-${which}.ics"`,
    },
  });
}

export async function POST(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const body = await request.text();
  if (body.length > MAX_BYTES) return json({ error: "too large" }, 413);
  let input: Record<string, unknown>;
  try {
    input = JSON.parse(body);
  } catch {
    return json({ error: "body is not JSON" }, 400);
  }
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return json({ error: "body must be a JSON object" }, 400);
  }

  // ---- Google → פוקוס ----
  if (url.searchParams.has("events")) {
    const urls = input.urls;
    const from = String(input.from ?? "");
    const to = String(input.to ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) {
      return json({ error: "from/to: YYYY-MM-DD" }, 400);
    }
    if (!Array.isArray(urls) || urls.length > MAX_URLS || !urls.every((u) => typeof u === "string")) {
      return json({ error: "urls: string[]" }, 400);
    }
    // Only Google's own secret iCal addresses — this is not a general proxy.
    const bad = (urls as string[]).find((u) => !GOOGLE_ICAL.test(u.trim()));
    if (bad !== undefined) return json({ error: "not a Google Calendar iCal address" }, 400);
    const calendars = await Promise.all((urls as string[]).map((u) => readGoogle(u.trim(), from, to)));
    return json({ calendars, from, to, at: Date.now() });
  }

  // ---- פוקוס → Google ----
  if (url.searchParams.has("feed")) {
    const key = (request.headers.get("x-feed-key") ?? "").trim();
    if (!KEY_RE.test(key)) return json({ error: "bad feed key" }, 401);
    const items = validFeed(input.items);
    if (!items) return json({ error: "items: [{uid,title,date,cal,...}]" }, 400);
    const { id, aes } = await derive(key);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const plain = enc.encode(JSON.stringify({ items, updatedAt: Date.now() }));
    const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aes, plain));
    await put(feedPath(id), JSON.stringify({ v: 1, iv: b64(iv), data: b64(cipher) }), {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/json",
    });
    return json({ ok: true, count: items.length });
  }

  return json({ error: "use ?events=1 or ?feed=1" }, 400);
}

// Exposed for the local test script only.
export const __test = { parseCalendar, instancesOf, renderFeed };
