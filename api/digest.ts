// ---------------------------------------------------------------------------
// /api/digest — the morning mail report, written by a scheduled cloud agent and
// read by one phone, plus the agent's memory between mornings.
//
// There are no accounts. A personal digest key (a long random string) is both
// the address and the lock. The server derives an id and an AES-GCM key from
// it, stores only ciphertext under the id, and never keeps the key itself.
//
//  Report
//   • POST            X-Digest-Key + report JSON  → encrypt and store
//   • GET ?id=<id>                                → ciphertext (the phone
//                                                   decrypts; src/lib/digest.ts)
//  Memory (what the agent should know every morning)
//   • GET  ?memory=1  X-Digest-Key                → decrypted memory JSON
//   • POST ?memory=1  X-Digest-Key + partial JSON → merged field by field, so
//                                                   the app writing
//                                                   `instructions` and the agent
//                                                   writing `state` never clobber
//                                                   each other.
//
// The key travels as X-Digest-Key: the cloud sandbox's egress proxy strips
// Authorization (still accepted as a fallback).
// ---------------------------------------------------------------------------
import { get, put } from "@vercel/blob";

declare const process: { env: Record<string, string | undefined> };

const ID = /^[0-9a-f]{64}$/;
const KEY_RE = /^[A-Za-z0-9_-]{24,128}$/;
const MAX_BYTES = 200 * 1024;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

const enc = new TextEncoder();
const reportPath = (id: string) => `digests/${id}.json`;
const memoryPath = (id: string) => `digest-memory/${id}.json`;
const academicPath = (id: string) => `academic/${id}.json`;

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

function keyFrom(request: Request): string | null {
  const auth = request.headers.get("authorization") ?? "";
  const key = (request.headers.get("x-digest-key") ?? auth.replace(/^Bearer\s+/i, "")).trim();
  return KEY_RE.test(key) ? key : null;
}

async function derive(key: string) {
  const id = hex(await sha256(`maslul:digest:id:${key}`));
  const aes = await crypto.subtle.importKey(
    "raw",
    await sha256(`maslul:digest:key:${key}`),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
  return { id, aes };
}

async function seal(aes: CryptoKey, value: unknown): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aes, enc.encode(JSON.stringify(value))),
  );
  return JSON.stringify({ v: 1, iv: b64(iv), data: b64(cipher) });
}

async function readBlob(path: string): Promise<string | null> {
  try {
    const found = await get(path, { access: "private", useCache: false });
    if (!found || found.statusCode !== 200) return null;
    return await new Response(found.stream).text();
  } catch {
    return null;
  }
}

async function writeBlob(path: string, body: string) {
  await put(path, body, {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
  });
}

interface Memory {
  /** Standing guidance the user writes in the app. */
  instructions?: string;
  /** Things the user asked the agent to remember ("תזכור ש…"). */
  notes?: string[];
  /** The agent's own running picture: last report, open items, what is done. */
  state?: string;
  /**
   * One organised document the agent keeps about the student — what they
   * want and what they do — rewritten as instructions and notes accumulate.
   */
  profile?: string;
  /** The agent's knowledge base per course: lecturer, schedule, grading, rules. */
  courses?: string;
  /** Report items the student ticked off in the app — finished, stop listing them. */
  done?: string[];
  updatedAt?: number;
}

async function loadMemory(id: string, aes: CryptoKey): Promise<Memory> {
  const text = await readBlob(memoryPath(id));
  if (!text) return {};
  try {
    const env = JSON.parse(text) as { iv: string; data: string };
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromB64(env.iv) },
      aes,
      fromB64(env.data),
    );
    return JSON.parse(new TextDecoder().decode(plain)) as Memory;
  } catch {
    return {};
  }
}

// ---- 🎓 the academic calendar ----------------------------------------------------
// The Moodle (lemida) calendar export is mostly noise — a Zoom link for every
// lecture. What matters is what must be handed in, and exams. A cloud agent
// sorts it every two days (keep / drop, a clean title, a kind); in between, a
// refresh from the app re-reads the calendar and sorts new events by the rules
// below, while keeping every decision the agent already made.

type AcademicKind = "hw" | "project" | "exam" | "quiz" | "lab" | "other";

interface AcademicItem {
  uid: string;
  title: string;
  course?: string;
  date: string; // YYYY-MM-DD, Israel time
  time?: string; // HH:MM
  kind: AcademicKind;
  note?: string;
  /** Sorted by the rules, not (yet) by the agent. */
  auto?: boolean;
}

interface Academic {
  ical?: string;
  items: AcademicItem[];
  /** Calendar uids the agent decided are noise. */
  dropped: string[];
  updatedAt?: number;
  agentAt?: number;
}

interface RawEvent {
  uid: string;
  title: string;
  course?: string;
  date: string;
  time?: string;
}

const ICAL_RE = /^https:\/\/lemida\.biu\.ac\.il\/calendar\/export_execute\.php\?/;

async function loadAcademic(id: string, aes: CryptoKey): Promise<Academic> {
  const empty: Academic = { items: [], dropped: [] };
  const text = await readBlob(academicPath(id));
  if (!text) return empty;
  try {
    const env = JSON.parse(text) as { iv: string; data: string };
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromB64(env.iv) },
      aes,
      fromB64(env.data),
    );
    return { ...empty, ...(JSON.parse(new TextDecoder().decode(plain)) as Academic) };
  } catch {
    return empty;
  }
}

const IL = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jerusalem",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function ilParts(at: Date): { date: string; time: string } {
  const p = Object.fromEntries(IL.formatToParts(at).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/** An iCal DTSTART → Israel date + time. "Due at midnight" reads as 23:59 the day before. */
function ilDateTime(v: string): { date: string; time?: string } | null {
  const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})\d{2}(Z?))?$/);
  if (!m) return null;
  const [, y, mo, d, h, mi, z] = m;
  if (h === undefined) return { date: `${y}-${mo}-${d}` };
  const at = z
    ? new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi))
    : new Date(`${y}-${mo}-${d}T${h}:${mi}:00+02:00`);
  const here = ilParts(at);
  if (here.time === "00:00") return { date: ilParts(new Date(at.getTime() - 60_000)).date, time: "23:59" };
  return here;
}

function unescapeIcs(s: string): string {
  return s.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1").trim();
}

function parseIcs(text: string): RawEvent[] {
  const unfolded = text.replace(/\r?\n[ \t]/g, "");
  const out: RawEvent[] = [];
  for (const block of unfolded.split("BEGIN:VEVENT").slice(1)) {
    const f: Record<string, string> = {};
    for (const line of block.split(/\r?\n/)) {
      const m = line.match(/^([A-Z-]+)(?:;[^:]*)?:(.*)$/);
      if (m && !(m[1] in f)) f[m[1]] = m[2];
    }
    const when = f.DTSTART ? ilDateTime(f.DTSTART.trim()) : null;
    if (!f.UID || !when) continue;
    out.push({
      uid: f.UID.trim(),
      title: unescapeIcs(f.SUMMARY ?? ""),
      course: f.LOCATION ? unescapeIcs(f.LOCATION) || undefined : undefined,
      ...when,
    });
  }
  return out;
}

const STRONG = /\bdue\b|closes|deadline|submi|הגשה|להגיש|מבחן|\bexam|בוחן|quiz|מועד [אב]/i;
const NOISE = /zoom|זום|קישור|\blink\b|recurring|lecture|הרצא|תרגול|opens|נפתח|attendance|נוכחות|office hours|שעות קבלה/i;
const WEAK = /homework|assignment|project|פרויקט|עבודה|מטלה|תרגיל|דו["״]?ח|report|\blab\b|מעבדה/i;

function kindOf(t: string): AcademicKind {
  if (/מבחן|\bexam|מועד [אב]/i.test(t)) return "exam";
  if (/בוחן|quiz/i.test(t)) return "quiz";
  if (/פרויקט|project|עבודה|paper|final/i.test(t)) return "project";
  if (/מעבדה|\blab\b|דו["״]?ח|report/i.test(t)) return "lab";
  if (/homework|assignment|תרגיל|מטלה/i.test(t)) return "hw";
  return "other";
}

function cleanTitle(t: string): string {
  return t
    .replace(/\s+is due$/i, "")
    .replace(/\s+closes$/i, "")
    .replace(/^יש להגיש את\s+/, "")
    .replace(/^['"״׳](.*)['"״׳]$/, "$1")
    .trim();
}

/** Rules, for calendar events the agent has not looked at yet. */
function ruleKeep(e: RawEvent): boolean {
  if (STRONG.test(e.title)) return true;
  if (NOISE.test(e.title)) return false;
  return WEAK.test(e.title);
}

async function fetchCalendar(ical: string): Promise<RawEvent[]> {
  const res = await fetch(ical, { headers: { accept: "text/calendar" }, redirect: "manual" });
  if (!res.ok) throw new Error(`calendar ${res.status}`);
  const text = await res.text();
  // lemida sometimes answers with a challenge page instead of the calendar —
  // that is "unavailable right now", never "you have no deadlines".
  if (!text.includes("BEGIN:VCALENDAR")) throw new Error("calendar unavailable");
  return parseIcs(text);
}

/** Re-read the calendar: keep the agent's decisions, sort anything new by rule. */
function mergeCalendar(acad: Academic, events: RawEvent[]): AcademicItem[] {
  const prev = new Map(acad.items.map((i) => [i.uid, i]));
  const dropped = new Set(acad.dropped);
  const out: AcademicItem[] = [];
  for (const e of events) {
    if (dropped.has(e.uid)) continue;
    const had = prev.get(e.uid);
    if (had && !had.auto) {
      out.push({ ...had, date: e.date, time: e.time, course: had.course ?? e.course });
    } else if (ruleKeep(e)) {
      out.push({
        uid: e.uid,
        title: cleanTitle(e.title),
        course: e.course,
        date: e.date,
        time: e.time,
        kind: kindOf(e.title),
        auto: true,
      });
    }
  }
  // Items the agent added from mail (no calendar event behind them) stay a week past their date.
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
  for (const i of acad.items) {
    if (!i.uid.includes("@") && i.date >= weekAgo) out.push(i);
  }
  return out.sort((a, b) => (a.date + (a.time ?? "")).localeCompare(b.date + (b.time ?? "")));
}

function academicView(a: Academic) {
  return { items: a.items, updatedAt: a.updatedAt, agentAt: a.agentAt, hasCalendar: !!a.ical };
}

const KINDS: AcademicKind[] = ["hw", "project", "exam", "quiz", "lab", "other"];

function validItems(v: unknown): AcademicItem[] | null {
  if (!Array.isArray(v)) return null;
  const out: AcademicItem[] = [];
  for (const x of v) {
    if (!x || typeof x !== "object") return null;
    const i = x as Record<string, unknown>;
    if (typeof i.uid !== "string" || typeof i.title !== "string") return null;
    if (typeof i.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(i.date)) return null;
    out.push({
      uid: i.uid,
      title: i.title,
      course: typeof i.course === "string" ? i.course : undefined,
      date: i.date,
      time: typeof i.time === "string" ? i.time : undefined,
      kind: KINDS.includes(i.kind as AcademicKind) ? (i.kind as AcademicKind) : "other",
      note: typeof i.note === "string" ? i.note : undefined,
    });
  }
  return out;
}

// ---- 🧭 the task coach (סוכן המשימות) --------------------------------------------
// A scheduled cloud agent that walks the user's life areas every evening. The
// app can't be read from outside (it lives on the phone), so it pushes a small
// snapshot of open tasks and goals here; the agent reads it, writes a check-in
// back (a picture per area, questions, suggestions), and the app sends the
// user's answers, which the agent reads on its next run. Same key, same seal.

const coachPath = (id: string) => `coach/${id}.json`;

interface CoachAnswer {
  qid: string;
  question?: string;
  choice?: string;
  text?: string;
  at: number;
}

interface Coach {
  /** What the app sent: open tasks, recent done, goals, areas. */
  snapshot?: Record<string, unknown>;
  snapshotAt?: number;
  /** What the agent wrote on its last run. */
  checkin?: Record<string, unknown>;
  checkinAt?: number;
  /** The user's replies since that run. */
  answers: CoachAnswer[];
  /** The agent's own running notes between runs. */
  notes?: string;
  updatedAt?: number;
}

async function loadCoach(id: string, aes: CryptoKey): Promise<Coach> {
  const empty: Coach = { answers: [] };
  const text = await readBlob(coachPath(id));
  if (!text) return empty;
  try {
    const env = JSON.parse(text) as { iv: string; data: string };
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromB64(env.iv) },
      aes,
      fromB64(env.data),
    );
    return { ...empty, ...(JSON.parse(new TextDecoder().decode(plain)) as Coach) };
  } catch {
    return empty;
  }
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);

async function postCoach(id: string, aes: CryptoKey, input: Record<string, unknown>) {
  const c = await loadCoach(id, aes);
  let touched = false;

  // The app: a fresh snapshot of the data.
  if ("snapshot" in input) {
    if (!isObj(input.snapshot)) return json({ error: "snapshot: object" }, 400);
    c.snapshot = input.snapshot;
    c.snapshotAt = Date.now();
    touched = true;
  }

  // The app: one answer to a question or a suggestion.
  if ("answer" in input) {
    const a = input.answer;
    if (!isObj(a) || typeof a.qid !== "string") return json({ error: "answer: {qid, choice?, text?}" }, 400);
    const str = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : undefined);
    c.answers = [
      ...c.answers.filter((x) => x.qid !== a.qid),
      { qid: a.qid, question: str(a.question, 500), choice: str(a.choice, 100), text: str(a.text, 2000), at: Date.now() },
    ].slice(-100);
    touched = true;
  }

  // The agent: tonight's check-in. Answers it has read are cleared with it.
  if ("checkin" in input) {
    const k = input.checkin;
    if (!isObj(k) || typeof k.headline !== "string") return json({ error: "checkin: {headline, ...}" }, 400);
    c.checkin = k;
    c.checkinAt = Date.now();
    if (typeof input.answersReadUntil === "number") {
      const until = input.answersReadUntil;
      c.answers = c.answers.filter((x) => x.at > until);
    }
    touched = true;
  }

  // The agent: its own notes for next time.
  if ("notes" in input) {
    if (typeof input.notes !== "string") return json({ error: "notes: string" }, 400);
    c.notes = input.notes.slice(0, 20000);
    touched = true;
  }

  if (!touched) return json({ error: "send snapshot, answer, checkin and/or notes" }, 400);
  c.updatedAt = Date.now();
  await writeBlob(coachPath(id), await seal(aes, c));
  return json({ ok: true, ...c });
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (url.searchParams.has("ping")) {
    return json({ configured: !!process.env.BLOB_READ_WRITE_TOKEN });
  }

  if (url.searchParams.has("coach")) {
    const key = keyFrom(request);
    if (!key) return json({ error: "bad key" }, 401);
    const { id, aes } = await derive(key);
    return json(await loadCoach(id, aes));
  }

  if (url.searchParams.has("memory")) {
    const key = keyFrom(request);
    if (!key) return json({ error: "bad key" }, 401);
    const { id, aes } = await derive(key);
    return json(await loadMemory(id, aes));
  }

  if (url.searchParams.has("academic")) {
    const key = keyFrom(request);
    if (!key) return json({ error: "bad key" }, 401);
    const { id, aes } = await derive(key);
    const acad = await loadAcademic(id, aes);
    // The agent asks for every raw calendar event, to make its own decisions.
    if (url.searchParams.has("raw")) {
      if (!acad.ical) return json({ error: "no calendar connected" }, 404);
      try {
        const events = await fetchCalendar(acad.ical);
        return json({ events, ...academicView(acad), dropped: acad.dropped });
      } catch (e) {
        return json({ error: String(e) }, 502);
      }
    }
    return json(academicView(acad));
  }

  const id = url.searchParams.get("id") ?? "";
  if (!ID.test(id)) return json({ error: "bad id" }, 400);
  const text = await readBlob(reportPath(id));
  if (!text) return json({ error: "not found" }, 404);
  return new Response(text, {
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

export async function POST(request: Request): Promise<Response> {
  const key = keyFrom(request);
  if (!key) return json({ error: "bad key" }, 401);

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

  const { id, aes } = await derive(key);

  // ---- 🧭 the task coach ----
  if (new URL(request.url).searchParams.has("coach")) {
    return postCoach(id, aes, input);
  }

  // ---- memory: merge only the fields that were sent ----
  if (new URL(request.url).searchParams.has("memory")) {
    const patch: Memory = {};
    if ("instructions" in input) {
      if (typeof input.instructions !== "string") return json({ error: "instructions: string" }, 400);
      patch.instructions = input.instructions;
    }
    if ("notes" in input) {
      if (!Array.isArray(input.notes) || !input.notes.every((n) => typeof n === "string")) {
        return json({ error: "notes: string[]" }, 400);
      }
      patch.notes = input.notes as string[];
    }
    if ("state" in input) {
      if (typeof input.state !== "string") return json({ error: "state: string" }, 400);
      patch.state = input.state;
    }
    if ("done" in input) {
      if (!Array.isArray(input.done) || !input.done.every((n) => typeof n === "string")) {
        return json({ error: "done: string[]" }, 400);
      }
      patch.done = (input.done as string[]).slice(-200);
    }
    if ("courses" in input) {
      if (typeof input.courses !== "string") return json({ error: "courses: string" }, 400);
      patch.courses = input.courses;
    }
    if ("profile" in input) {
      if (typeof input.profile !== "string") return json({ error: "profile: string" }, 400);
      patch.profile = input.profile;
    }
    if (!Object.keys(patch).length) {
      return json({ error: "send instructions, notes, state, profile, courses and/or done" }, 400);
    }
    const next: Memory = { ...(await loadMemory(id, aes)), ...patch, updatedAt: Date.now() };
    await writeBlob(memoryPath(id), await seal(aes, next));
    return json({ ok: true, memory: next });
  }

  // ---- 🎓 academic calendar ----
  if (new URL(request.url).searchParams.has("academic")) {
    const acad = await loadAcademic(id, aes);

    // Connect (or replace) the Moodle calendar link.
    if ("ical" in input) {
      if (typeof input.ical !== "string" || !ICAL_RE.test(input.ical)) {
        return json({ error: "ical must be a lemida.biu.ac.il calendar export link" }, 400);
      }
      acad.ical = input.ical;
    }

    // The agent's decisions: the items to show, and the calendar uids that are noise.
    if ("items" in input) {
      const items = validItems(input.items);
      if (!items) return json({ error: "items: [{uid,title,date,kind,...}]" }, 400);
      acad.items = items;
      if (Array.isArray(input.dropped)) {
        acad.dropped = (input.dropped as unknown[]).filter((u): u is string => typeof u === "string");
      }
      acad.agentAt = Date.now();
      acad.updatedAt = Date.now();
    }

    // A refresh from the app (or a newly connected link): re-read the calendar now.
    if (input.refresh === true || "ical" in input) {
      if (!acad.ical) return json({ error: "no calendar connected" }, 404);
      try {
        acad.items = mergeCalendar(acad, await fetchCalendar(acad.ical));
        acad.updatedAt = Date.now();
      } catch (e) {
        return json({ error: String(e) }, 502);
      }
    }

    await writeBlob(academicPath(id), await seal(aes, acad));
    return json({ ok: true, ...academicView(acad) });
  }

  // ---- report ----
  if (typeof input.headline !== "string" || !Array.isArray(input.courses)) {
    return json({ error: "need { headline: string, courses: [] }" }, 400);
  }
  await writeBlob(reportPath(id), await seal(aes, { ...input, receivedAt: Date.now() }));
  return json({ ok: true });
}
