// ---------------------------------------------------------------------------
// גיבוי אוטומטי — backup that happens by itself.
//
// Turn it on once and a backup code is created (e.g. K7F3-9XM2-QW4R-…). From
// then on every change is encrypted on the device with a key derived from that
// code and uploaded to /api/backup; opening the app on another phone and typing
// the same code brings everything over, and keeps the two in sync.
//
//  • The code never leaves the device. The server gets SHA-256(code) as an id
//    and an AES-GCM ciphertext it cannot read.
//  • Sync is always pull → merge → push. The cloud holds one snapshot, so
//    pushing without merging first would erase whatever another device added.
//    The merge is the same id-by-id, newest-wins merge the file import uses,
//    and deletions travel as tombstones (see stampChanges in store.ts).
// ---------------------------------------------------------------------------
import { actions, onDataChanged } from "./store";

const KEY = "maslul.cloud.v1";
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"; // no 0/O, 1/I/L — easy to type

export interface CloudStatus {
  code: string;
  lastSync?: number;
  error?: string;
  syncing?: boolean;
}

// ---- state + listeners ------------------------------------------------------
let status: CloudStatus | null = read();
const listeners = new Set<() => void>();

function read(): CloudStatus | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as CloudStatus) : null;
  } catch {
    return null;
  }
}

function write(next: CloudStatus | null) {
  status = next;
  try {
    if (next) {
      const { syncing: _s, ...keep } = next;
      void _s;
      localStorage.setItem(KEY, JSON.stringify(keep));
    } else localStorage.removeItem(KEY);
  } catch {
    /* storage full — status still lives in memory */
  }
  for (const l of listeners) l();
}

export function cloudStatus(): CloudStatus | null {
  return status;
}

export function onCloudChange(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

// ---- the code -----------------------------------------------------------------
export function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  const chars = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]);
  return [0, 4, 8, 12, 16].map((i) => chars.slice(i, i + 4).join("")).join("-");
}

export function normalizeCode(code: string): string {
  return code.toUpperCase().replace(/[^0-9A-Z]/g, "");
}

export function formatCode(code: string): string {
  const n = normalizeCode(code);
  return n.match(/.{1,4}/g)?.join("-") ?? n;
}

// ---- crypto -------------------------------------------------------------------
const enc = new TextEncoder();
const dec = new TextDecoder();

function toB64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

function fromB64(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(s.length));
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

const derived = new Map<string, Promise<{ id: string; key: CryptoKey }>>();

function derive(code: string) {
  const n = normalizeCode(code);
  let p = derived.get(n);
  if (!p) {
    p = (async () => {
      const digest = await crypto.subtle.digest("SHA-256", enc.encode(`maslul:id:${n}`));
      const id = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
      const material = await crypto.subtle.importKey("raw", enc.encode(n), "PBKDF2", false, [
        "deriveKey",
      ]);
      const key = await crypto.subtle.deriveKey(
        { name: "PBKDF2", salt: enc.encode("maslul:backup:v1"), iterations: 150_000, hash: "SHA-256" },
        material,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"],
      );
      return { id, key };
    })();
    derived.set(n, p);
  }
  return p;
}

// ---- the server ---------------------------------------------------------------
let available: Promise<boolean> | null = null;

/** Is the cloud storage connected on the server? Cached for the session. */
export function cloudAvailable(): Promise<boolean> {
  if (!available) {
    available = fetch("/api/backup?ping=1", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { configured: false }))
      .then((j: { configured?: boolean }) => !!j.configured)
      .catch(() => false);
  }
  return available;
}

async function pull(code: string): Promise<boolean> {
  const { id, key } = await derive(code);
  const res = await fetch(`/api/backup?id=${id}`, { cache: "no-store" });
  if (res.status === 404) return false;
  if (!res.ok) throw new Error("השרת לא זמין כרגע");
  const env = (await res.json()) as { iv: string; data: string };
  let text: string;
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromB64(env.iv) },
      key,
      fromB64(env.data),
    );
    text = dec.decode(plain);
  } catch {
    throw new Error("הקוד לא מתאים לגיבוי");
  }
  if (!actions.mergeJSON(text)) throw new Error("הגיבוי פגום");
  return true;
}

async function push(code: string) {
  const { id, key } = await derive(code);
  // Compact: the pretty-printed export is for people reading a file.
  const body = JSON.stringify(JSON.parse(actions.exportJSON()));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(body));
  const res = await fetch(`/api/backup?id=${id}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ v: 1, iv: toB64(iv), data: toB64(cipher), at: Date.now() }),
  });
  if (!res.ok) throw new Error(res.status === 413 ? "הגיבוי גדול מדי" : "השרת לא זמין כרגע");
}

// ---- sync -----------------------------------------------------------------------
let inFlight: Promise<void> | null = null;
/** Set while a sync is merging: those writes are not "new local changes". */
let merging = false;

export function syncNow(): Promise<void> {
  const s = status;
  if (!s) return Promise.resolve();
  if (inFlight) return inFlight;
  write({ ...s, syncing: true, error: undefined });
  inFlight = (async () => {
    try {
      merging = true;
      await pull(s.code);
      merging = false;
      await push(s.code);
      const now = Date.now();
      write({ code: s.code, lastSync: now });
      actions.setSetting("lastBackupAt", now);
    } catch (e) {
      write({ ...s, syncing: false, error: e instanceof Error ? e.message : "משהו השתבש" });
      throw e;
    } finally {
      merging = false;
      inFlight = null;
    }
  })();
  return inFlight;
}

/**
 * Turn backup on. With a new code the device's data becomes the first backup;
 * with an existing one, the backup is merged in first — nothing is lost on
 * either side.
 */
export async function connectCloud(
  code: string,
  opts: { mustExist?: boolean } = {},
): Promise<void> {
  // Joining an existing backup: a mistyped code must say so, not quietly
  // start a fresh backup under the wrong code.
  if (opts.mustExist) {
    let found: boolean;
    try {
      merging = true;
      found = await pull(code);
    } finally {
      merging = false;
    }
    if (!found) throw new Error("לא נמצא גיבוי עם הקוד הזה");
  }
  write({ code: formatCode(code) });
  try {
    await syncNow();
  } catch (e) {
    // A wrong code must not stay connected — it would keep failing.
    if (e instanceof Error && e.message === "הקוד לא מתאים לגיבוי") write(null);
    throw e;
  }
}

export function disconnectCloud() {
  write(null);
}

let started = false;

/** Sync on open, after changes (coalesced), and when the app comes back. */
export function startCloudSync() {
  if (started) return;
  started = true;
  if (status) void syncNow().catch(() => {});

  let timer: ReturnType<typeof setTimeout> | undefined;
  onDataChanged(() => {
    if (!status || merging) return;
    clearTimeout(timer);
    timer = setTimeout(() => void syncNow().catch(() => {}), 12_000);
  });

  let lastVisible = 0;
  document.addEventListener("visibilitychange", () => {
    if (!status) return;
    if (document.visibilityState === "hidden") {
      // Leaving the app: send what is pending now rather than in 12 seconds.
      if (timer) {
        clearTimeout(timer);
        void syncNow().catch(() => {});
      }
    } else if (Date.now() - lastVisible > 30_000) {
      lastVisible = Date.now();
      void syncNow().catch(() => {});
    }
  });
}
