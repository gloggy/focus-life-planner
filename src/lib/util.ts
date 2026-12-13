import type { CSSProperties } from "react";
import type { Area, Priority, ReminderOffset, Repeat } from "./types";

/**
 * The custom properties every colour-carrying card reads. Anything with an
 * area gets that area's colour; anything without falls back to a neutral so
 * "כללי" never borrows the accent and looks like a category of its own.
 * `--area-grad` is only set for areas that have one, so `var(--area-grad, …)`
 * is the natural way to say "gradient if there is one, flat colour otherwise".
 */
export function areaVars(area?: Area): CSSProperties {
  const vars: Record<string, string> = {
    "--area": area?.color || "var(--area-none)",
  };
  if (area?.gradient) vars["--area-grad"] = area.gradient;
  return vars as CSSProperties;
}

/** Marks a card as gradient-painted so CSS can switch to the full colours. */
export function gradAttr(area?: Area): "" | undefined {
  return area?.gradient ? "" : undefined;
}

export function uid(): string {
  return (
    Date.now().toString(36) + Math.random().toString(36).slice(2, 9)
  );
}

export function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

// ---- dates -----------------------------------------------------------------
// Dates are handled as local "YYYY-MM-DD" strings so nothing shifts across
// timezones. Never use toISOString() for a calendar day.

export function toISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function fromISO(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function todayISO(): string {
  return toISO(new Date());
}

export function addDays(d: Date, n: number): Date {
  const out = new Date(d);
  out.setDate(out.getDate() + n);
  return out;
}

export function addDaysISO(iso: string, n: number): string {
  return toISO(addDays(fromISO(iso), n));
}

export function addMonths(d: Date, n: number): Date {
  const out = new Date(d);
  out.setMonth(out.getMonth() + n);
  return out;
}

export function startOfWeek(d: Date, weekStart = 0): Date {
  const out = new Date(d);
  const diff = (out.getDay() - weekStart + 7) % 7;
  out.setDate(out.getDate() - diff);
  out.setHours(0, 0, 0, 0);
  return out;
}

/**
 * The coming Friday — today if today already is Friday. A weekly mission is
 * one that has to happen "sometime this week", and the week's last real day is
 * the honest deadline for it.
 */
export function nextFridayISO(from: Date = new Date()): string {
  const d = new Date(from);
  d.setDate(d.getDate() + ((5 - d.getDay() + 7) % 7));
  return toISO(d);
}

export function weekDays(anchor: Date, weekStart = 0): Date[] {
  const s = startOfWeek(anchor, weekStart);
  return Array.from({ length: 7 }, (_, i) => addDays(s, i));
}

export function sameDay(a: Date, b: Date): boolean {
  return toISO(a) === toISO(b);
}

export function isToday(iso?: string): boolean {
  return !!iso && iso === todayISO();
}

export function isPast(iso?: string): boolean {
  return !!iso && iso < todayISO();
}

/** Days from today to `iso` (negative = past). */
export function daysUntil(iso: string): number {
  const a = fromISO(todayISO()).getTime();
  const b = fromISO(iso).getTime();
  return Math.round((b - a) / 86_400_000);
}

export const HE_DAYS_LONG = [
  "יום ראשון",
  "יום שני",
  "יום שלישי",
  "יום רביעי",
  "יום חמישי",
  "יום שישי",
  "שבת",
];
export const HE_DAYS_SHORT = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];
export const HE_MONTHS = [
  "ינואר",
  "פברואר",
  "מרץ",
  "אפריל",
  "מאי",
  "יוני",
  "יולי",
  "אוגוסט",
  "ספטמבר",
  "אוקטובר",
  "נובמבר",
  "דצמבר",
];

export function dayName(d: Date): string {
  return HE_DAYS_LONG[d.getDay()];
}

export function dayShort(d: Date): string {
  return HE_DAYS_SHORT[d.getDay()];
}

/** "12 ביולי" */
export function formatDayMonth(d: Date): string {
  return `${d.getDate()} ב${HE_MONTHS[d.getMonth()]}`;
}

/** "יום שני, 12 ביולי" */
export function formatLongDate(d: Date): string {
  return `${dayName(d)}, ${formatDayMonth(d)}`;
}

/** Human relative label for a due date. */
export function relativeDay(iso: string): string {
  const n = daysUntil(iso);
  if (n === 0) return "היום";
  if (n === 1) return "מחר";
  if (n === 2) return "מחרתיים";
  if (n === -1) return "אתמול";
  if (n < 0) return `לפני ${Math.abs(n)} ימים`;
  if (n <= 6) return `בעוד ${n} ימים`;
  const d = fromISO(iso);
  return formatDayMonth(d);
}

export function timeToMinutes(t?: string): number | undefined {
  if (!t) return undefined;
  const [h, m] = t.split(":").map(Number);
  if (Number.isNaN(h)) return undefined;
  return h * 60 + (m || 0);
}

export function minutesToTime(min: number): string {
  const m = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(
    Math.round(m % 60),
  ).padStart(2, "0")}`;
}

export function nowMinutes(): number {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

// ---- numbers ---------------------------------------------------------------
// ---- priority --------------------------------------------------------------
export const PRIORITY_LABEL: Record<Priority, string> = {
  3: "גבוהה",
  2: "בינונית",
  1: "נמוכה",
};

export const PRIORITY_COLOR: Record<Priority, string> = {
  3: "#fb7185",
  2: "#fbbf24",
  1: "#38bdf8",
};

// ---- reminders -------------------------------------------------------------
export const REMINDER_LABEL: Record<ReminderOffset, string> = {
  none: "ללא",
  at: "בזמן עצמו",
  "10m": "10 דק׳ לפני",
  "30m": "30 דק׳ לפני",
  "1h": "שעה לפני",
  "3h": "3 שעות לפני",
  "1d": "יום לפני",
};

export const REPEAT_LABEL: Record<Repeat, string> = {
  none: "לא חוזר",
  daily: "כל יום",
  weekly: "כל שבוע",
  monthly: "כל חודש",
};

const OFFSET_MS: Record<Exclude<ReminderOffset, "none">, number> = {
  at: 0,
  "10m": 10 * 60_000,
  "30m": 30 * 60_000,
  "1h": 60 * 60_000,
  "3h": 3 * 60 * 60_000,
  "1d": 24 * 60 * 60_000,
};

/**
 * Epoch ms a reminder should fire, or null when it cannot be scheduled.
 * A date without a time is treated as 09:00 that morning.
 */
export function reminderTimestamp(
  reminder: ReminderOffset,
  date?: string,
  time?: string,
): number | null {
  if (reminder === "none" || !date) return null;
  const d = fromISO(date);
  const mins = timeToMinutes(time);
  d.setHours(mins == null ? 9 : Math.floor(mins / 60));
  d.setMinutes(mins == null ? 0 : mins % 60);
  d.setSeconds(0, 0);
  const at = d.getTime() - OFFSET_MS[reminder];
  return Number.isFinite(at) ? at : null;
}

// ---- colors ----------------------------------------------------------------
/** rgba() tint of a #rrggbb color — safe everywhere (8-digit hex is not). */
export function tint(hex: string, alpha: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return `rgba(124,108,255,${alpha})`;
  const int = parseInt(m[1], 16);
  const r = (int >> 16) & 255;
  const g = (int >> 8) & 255;
  const b = int & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

/**
 * Every colour a list, habit or note can wear. Kept bright enough to read as a
 * tint on the dark surfaces and dark enough to read on the light ones — that is
 * why there are no pastels and no near-blacks here.
 */
export const PALETTE = [
  // violets & blues
  "#7c6cff",
  "#a78bfa",
  "#818cf8",
  "#60a5fa",
  "#38bdf8",
  "#22d3ee",
  // greens
  "#2dd4bf",
  "#34d399",
  "#4ade80",
  "#a3e635",
  // warms
  "#fbbf24",
  "#f59e0b",
  "#fb923c",
  "#f97316",
  // reds & pinks
  "#fb7185",
  "#f43f5e",
  "#f472b6",
  "#e879f9",
  "#c084fc",
  // neutrals with a hue, for the lists that should stay quiet
  "#94a3b8",
  "#a8a29e",
];

// ---- misc ------------------------------------------------------------------
export function groupBy<T, K extends string>(
  arr: T[],
  key: (item: T) => K,
): Record<K, T[]> {
  const out = {} as Record<K, T[]>;
  for (const item of arr) {
    const k = key(item);
    (out[k] ||= []).push(item);
  }
  return out;
}

export function sum(arr: number[]): number {
  return arr.reduce((a, b) => a + b, 0);
}

/** Deterministic 0..n-1 pick from a string seed (for quote of the day). */
export function seededIndex(seed: string, n: number): number {
  if (n <= 0) return 0;
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % n;
}
