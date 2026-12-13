// ---------------------------------------------------------------------------
// דוח הבוקר — the morning mail report a scheduled cloud agent writes to
// /api/digest. This phone holds the personal digest key (entered once in
// הגדרות); from it come both the id to ask for and the key to decrypt with —
// the same derivation as api/digest.ts. Without a key the feature is invisible.
//
// The key and the last report live in their own localStorage entries, outside
// the app data, so they never travel in a backup file or to another device.
// ---------------------------------------------------------------------------

const KEY_STORE = "maslul.digest.key.v1";
const CACHE = "maslul.digest.cache.v1";
const SEEN = "maslul.digest.seen.v1";
const DONE = "maslul.digest.done.v1";

/** The three folders the report is sorted into. */
export type DigestFolder = "לימודים" | "פרויקטים" | "כללי";

/** One line of the report's top sections (🆕 חדש / ✅ מה צריך לעשות). */
export interface DigestLine {
  text: string;
  folder?: DigestFolder | string;
  /** The course or project card it belongs to. */
  course?: string;
  /** Short date for the eye, like "ג׳ 8/12". */
  when?: string;
  /** The same date as YYYY-MM-DD, for sorting and "this week". */
  date?: string;
}

export interface DigestCourse {
  name: string;
  /** לימודים / פרויקטים / כללי — older reports leave it out (= לימודים). */
  folder?: DigestFolder | string;
  /** One line: how this course stands right now. */
  status?: string;
  /** What arrived by mail lately. */
  updates?: string[];
  deadlines?: Array<{ what: string; when: string }>;
  /** What is waiting on me. */
  todo?: string[];
  /** The standing basics: lecturer, when/where, grading, requirements, rules. */
  info?: string[];
}

export interface Digest {
  date?: string;
  headline: string;
  courses: DigestCourse[];
  /** What arrived since the last report (v2 reports). */
  new?: DigestLine[];
  /** Everything open, each with its folder and date (v2 reports). */
  todo?: DigestLine[];
  tasks?: string[];
  other?: string[];
  receivedAt?: number;
}

const enc = new TextEncoder();
const listeners = new Set<() => void>();
let snapshot: {
  key: string | null;
  digest: Digest | null;
  seenAt: number;
  /** Report items ticked off here (their text). */
  done: string[];
} = load();

function load() {
  let key: string | null = null;
  let digest: Digest | null = null;
  let seenAt = 0;
  let done: string[] = [];
  try {
    key = localStorage.getItem(KEY_STORE);
    const raw = localStorage.getItem(CACHE);
    digest = raw ? (JSON.parse(raw) as Digest) : null;
    seenAt = Number(localStorage.getItem(SEEN) || 0);
    done = JSON.parse(localStorage.getItem(DONE) || "[]") as string[];
  } catch {
    /* private mode — the feature just stays empty */
  }
  return { key, digest, seenAt, done };
}

function emit() {
  snapshot = load();
  for (const l of listeners) l();
}

export function digestState() {
  return snapshot;
}

export function onDigestChange(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function setDigestKey(key: string | null) {
  try {
    if (key) localStorage.setItem(KEY_STORE, key.trim());
    else {
      localStorage.removeItem(KEY_STORE);
      localStorage.removeItem(CACHE);
      localStorage.removeItem(SEEN);
      localStorage.removeItem(DONE);
    }
  } catch {
    /* ignore */
  }
  emit();
}

export function markDigestSeen() {
  try {
    localStorage.setItem(SEEN, String(Date.now()));
  } catch {
    /* ignore */
  }
  emit();
}

async function sha256(text: string): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(text)));
}

const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");

function fromB64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Fetch the latest report. Resolves to an error message, or null when fine. */
export async function refreshDigest(): Promise<string | null> {
  const key = snapshot.key;
  if (!key) return "אין קוד";
  try {
    const id = hex(await sha256(`maslul:digest:id:${key}`));
    const res = await fetch(`/api/digest?id=${id}`, { cache: "no-store" });
    if (res.status === 404) return "עוד לא הגיע דוח";
    if (!res.ok) return "השרת לא זמין";
    const env = (await res.json()) as { iv: string; data: string };
    const aes = await crypto.subtle.importKey(
      "raw",
      await sha256(`maslul:digest:key:${key}`),
      "AES-GCM",
      false,
      ["decrypt"],
    );
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromB64(env.iv) },
      aes,
      fromB64(env.data),
    );
    const digest = JSON.parse(new TextDecoder().decode(plain)) as Digest;
    localStorage.setItem(CACHE, JSON.stringify(digest));
    emit();
    return null;
  } catch {
    return "לא הצלחתי לפתוח את הדוח — בדוק את הקוד";
  }
}

/** Keep the report fresh: on start and whenever the app comes back to front. */
export function startDigest() {
  const go = () => {
    if (snapshot.key && navigator.onLine) void refreshDigest();
  };
  go();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") go();
  });
}

// ---- the agent's memory ---------------------------------------------------------
// Read and written through the server with the key (it merges field by field),
// so what is written here — the standing instructions, or a removed note — and
// what the agent writes each morning never overwrite each other.

export interface DigestMemory {
  /** Standing guidance, written here in the app. */
  instructions?: string;
  /** What the user asked the agent to remember in a morning's chat. */
  notes?: string[];
  /** The agent's own running picture — shown read-only. */
  state?: string;
  /** The agent's organised document about the student — editable here too. */
  profile?: string;
  /** Report items ticked off in the app. */
  done?: string[];
  updatedAt?: number;
}

export async function loadDigestMemory(): Promise<DigestMemory> {
  const key = snapshot.key;
  if (!key) throw new Error("no key");
  const res = await fetch("/api/digest?memory=1", {
    headers: { "x-digest-key": key },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as DigestMemory;
}

export async function saveDigestMemory(
  patch: Pick<DigestMemory, "instructions" | "notes" | "profile" | "done">,
): Promise<DigestMemory> {
  const key = snapshot.key;
  if (!key) throw new Error("no key");
  const res = await fetch("/api/digest?memory=1", {
    method: "POST",
    headers: { "x-digest-key": key, "content-type": "application/json" },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error(String(res.status));
  return ((await res.json()) as { memory: DigestMemory }).memory;
}

// ---- ticking report items off -------------------------------------------------
// Instant on the phone; then the agent's memory learns it too, so tomorrow's
// report treats the item as finished instead of listing it again.

const norm = (t: string) => t.trim().replace(/\s+/g, " ");

export function isDigestDone(text: string): boolean {
  return snapshot.done.includes(norm(text));
}

export function toggleDigestDone(text: string) {
  const t = norm(text);
  const on = !snapshot.done.includes(t);
  const next = on ? [...snapshot.done, t].slice(-200) : snapshot.done.filter((x) => x !== t);
  try {
    localStorage.setItem(DONE, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  emit();
  void (async () => {
    try {
      const mem = await loadDigestMemory();
      const server = (mem.done ?? []).filter((x) => x !== t);
      await saveDigestMemory({ done: on ? [...server, t] : server });
    } catch {
      /* offline — the phone still shows it ticked; the next tick syncs */
    }
  })();
}

// ---- 🎓 the academic calendar ---------------------------------------------------
// Homework, projects and exams from the lemida calendar — sorted by a cloud
// agent every two days, refreshable from here at any time (the server re-reads
// the calendar and keeps the agent's decisions). Cached for offline.

export type AcademicKind = "hw" | "project" | "exam" | "quiz" | "lab" | "other";

export interface AcademicItem {
  uid: string;
  title: string;
  course?: string;
  date: string;
  time?: string;
  kind: AcademicKind;
  note?: string;
  auto?: boolean;
}

export interface AcademicData {
  items: AcademicItem[];
  updatedAt?: number;
  agentAt?: number;
  hasCalendar?: boolean;
}

const ACAD = "maslul.academic.cache.v1";

export function cachedAcademic(): AcademicData | null {
  try {
    const raw = localStorage.getItem(ACAD);
    return raw ? (JSON.parse(raw) as AcademicData) : null;
  } catch {
    return null;
  }
}

// One parsed copy shared by every screen (the week, the month, the academic
// month), refreshed whenever the server answers.
let acadSnap: AcademicData | null = cachedAcademic();
const acadListeners = new Set<() => void>();

export function academicSnapshot(): AcademicData | null {
  return acadSnap;
}

export function onAcademicChange(cb: () => void): () => void {
  acadListeners.add(cb);
  return () => acadListeners.delete(cb);
}

/** The deadlines on one day — nothing at all on a phone without the report key. */
export function academicOn(iso: string): AcademicItem[] {
  if (!snapshot.key || !acadSnap) return [];
  return acadSnap.items.filter((i) => i.date === iso);
}

async function academicCall(init?: RequestInit): Promise<AcademicData> {
  const key = snapshot.key;
  if (!key) throw new Error("no key");
  const res = await fetch("/api/digest?academic=1", {
    cache: "no-store",
    ...init,
    headers: { "x-digest-key": key, "content-type": "application/json" },
  });
  if (!res.ok) throw new Error(String(res.status));
  const data = (await res.json()) as AcademicData;
  try {
    localStorage.setItem(ACAD, JSON.stringify(data));
  } catch {
    /* ignore */
  }
  acadSnap = data;
  for (const l of acadListeners) l();
  return data;
}

/** What the server has now. */
export function loadAcademic(): Promise<AcademicData> {
  return academicCall();
}

/** Re-read the lemida calendar right now. */
export function refreshAcademic(): Promise<AcademicData> {
  return academicCall({ method: "POST", body: JSON.stringify({ refresh: true }) });
}

/** The line ticked off in the report and here — the same "done" list. */
export function academicDoneText(i: AcademicItem): string {
  return i.course ? `${i.course}: ${i.title}` : i.title;
}
