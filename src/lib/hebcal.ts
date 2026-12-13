// ---------------------------------------------------------------------------
// חגים ומועדים — the Jewish year, computed on the device.
//
// The conversion comes from the browser's own Hebrew calendar (Intl with
// `ca-hebrew`, i.e. ICU), so there is no table to go stale, no library to load
// and nothing to fetch: it works offline in 2035 exactly as it does today.
//
// ICU numbers the months 1 = Tishri … and inserts Adar I as month 6 in a leap
// year, which pushes Nisan from 7 to 8. Everything here goes through a
// canonical name instead, so a holiday is written once and lands correctly in
// both kinds of year.
// ---------------------------------------------------------------------------
import { addDaysISO, fromISO, toISO } from "./util";

export type HolidayKind = "chag" | "moed" | "fast" | "national" | "minor";

export interface Holiday {
  id: string;
  title: string;
  emoji: string;
  kind: HolidayKind;
  iso: string;
}

type HMonth =
  | "tishri"
  | "heshvan"
  | "kislev"
  | "tevet"
  | "shevat"
  | "adar1"
  | "adar"
  | "nisan"
  | "iyar"
  | "sivan"
  | "tamuz"
  | "av"
  | "elul";

const MONTHS_PLAIN: HMonth[] = [
  "tishri",
  "heshvan",
  "kislev",
  "tevet",
  "shevat",
  "adar",
  "nisan",
  "iyar",
  "sivan",
  "tamuz",
  "av",
  "elul",
];

const MONTHS_LEAP: HMonth[] = [
  "tishri",
  "heshvan",
  "kislev",
  "tevet",
  "shevat",
  "adar1",
  "adar",
  "nisan",
  "iyar",
  "sivan",
  "tamuz",
  "av",
  "elul",
];

/** The 19-year cycle: 7 leap years, and Adar I only exists in those. */
function isLeapHebrewYear(y: number): boolean {
  return ((7 * y + 1) % 19) < 7;
}

let fmt: { m: Intl.DateTimeFormat; d: Intl.DateTimeFormat; y: Intl.DateTimeFormat } | null = null;

function formatters() {
  if (!fmt) {
    fmt = {
      m: new Intl.DateTimeFormat("en-u-ca-hebrew", { month: "numeric" }),
      d: new Intl.DateTimeFormat("en-u-ca-hebrew", { day: "numeric" }),
      y: new Intl.DateTimeFormat("en-u-ca-hebrew", { year: "numeric" }),
    };
  }
  return fmt;
}

/** The Hebrew date of a Gregorian day, as {year, month name, day}. */
function hebrewOf(date: Date): { hy: number; hm: HMonth; hd: number } | null {
  const f = formatters();
  const hy = parseInt(f.y.format(date).replace(/\D/g, ""), 10);
  const num = parseInt(f.m.format(date).replace(/\D/g, ""), 10);
  const hd = parseInt(f.d.format(date).replace(/\D/g, ""), 10);
  if (!hy || !num || !hd) return null;
  const list = isLeapHebrewYear(hy) ? MONTHS_LEAP : MONTHS_PLAIN;
  const hm = list[num - 1];
  return hm ? { hy, hm, hd } : null;
}

/** "כ״ו באלול" — the Hebrew date, for the day headers. */
let heFmt: Intl.DateTimeFormat | null = null;

export function hebrewDateLabel(iso: string): string {
  try {
    if (!heFmt) heFmt = new Intl.DateTimeFormat("he-u-ca-hebrew", { month: "long" });
    const d = fromISO(iso);
    const day = parseInt(formatters().d.format(d).replace(/\D/g, ""), 10);
    // The day in Hebrew letters, the way a Hebrew date is written: "כ״ד בתשרי".
    return `${hebrewNumeral(day)} ב${heFmt.format(d)}`;
  } catch {
    return "";
  }
}

// ---- the index -------------------------------------------------------------
/** ISO date -> holidays on it. Filled a Gregorian year at a time, then kept. */
const byIso = new Map<string, Holiday[]>();
const builtYears = new Set<number>();
/** Gregorian year -> "month:day" (Hebrew) -> the ISO dates it falls on that year. */
const dayIndex = new Map<number, Map<string, string[]>>();

function add(iso: string | undefined, h: Omit<Holiday, "iso">) {
  if (!iso) return;
  const list = byIso.get(iso) || [];
  if (list.some((x) => x.id === h.id)) return; // a neighbouring year built it
  list.push({ ...h, iso });
  byIso.set(iso, list);
}

/** Day of week of an ISO date: 0 = Sunday, 6 = Saturday. */
function dow(iso: string): number {
  return fromISO(iso).getDay();
}

/**
 * Every holiday of one Hebrew year, resolved through `at` — a lookup built
 * from the Gregorian year being indexed. A date outside that year comes back
 * undefined and is simply skipped: the neighbouring year will place it.
 */
function buildHebrewYear(hy: number, at: (m: HMonth, d: number) => string | undefined) {
  const leap = isLeapHebrewYear(hy);

  // ---- תשרי ----
  add(at("tishri", 1), { id: `rh1-${hy}`, title: "ראש השנה", emoji: "🍎", kind: "chag" });
  add(at("tishri", 2), { id: `rh2-${hy}`, title: "ראש השנה — יום שני", emoji: "🍎", kind: "chag" });

  // צום גדליה: never on Shabbat — it moves to Sunday.
  const gedaliah = at("tishri", 3);
  if (gedaliah) {
    add(dow(gedaliah) === 6 ? addDaysISO(gedaliah, 1) : gedaliah, {
      id: `gedaliah-${hy}`,
      title: "צום גדליה",
      emoji: "🕯️",
      kind: "fast",
    });
  }

  add(at("tishri", 9), { id: `erev-yk-${hy}`, title: "ערב יום כיפור", emoji: "🕊️", kind: "minor" });
  add(at("tishri", 10), { id: `yk-${hy}`, title: "יום הכיפורים", emoji: "🕊️", kind: "chag" });
  add(at("tishri", 15), { id: `sukkot-${hy}`, title: "סוכות", emoji: "🌿", kind: "chag" });
  for (let i = 16; i <= 20; i++) {
    add(at("tishri", i), {
      id: `sukkot-hm-${i}-${hy}`,
      title: `חול המועד סוכות`,
      emoji: "🌿",
      kind: "moed",
    });
  }
  add(at("tishri", 21), { id: `hoshana-${hy}`, title: "הושענא רבה", emoji: "🌿", kind: "moed" });
  add(at("tishri", 22), {
    id: `simchat-${hy}`,
    title: "שמיני עצרת ושמחת תורה",
    emoji: "📜",
    kind: "chag",
  });

  // ---- חנוכה: eight days from 25 Kislev, which spill into Tevet ----
  const hanukkah = at("kislev", 25);
  if (hanukkah) {
    for (let i = 0; i < 8; i++) {
      add(addDaysISO(hanukkah, i), {
        id: `hanukkah-${i + 1}-${hy}`,
        title: `חנוכה — נר ${i + 1}`,
        emoji: "🕎",
        kind: "moed",
      });
    }
  }

  // ---- טבת–אדר ----
  const tevet10 = at("tevet", 10);
  if (tevet10) {
    add(tevet10, { id: `tevet10-${hy}`, title: "צום עשרה בטבת", emoji: "🕯️", kind: "fast" });
  }
  add(at("shevat", 15), { id: `tubishvat-${hy}`, title: "ט״ו בשבט", emoji: "🌳", kind: "minor" });
  if (leap) {
    add(at("adar1", 14), { id: `purim-katan-${hy}`, title: "פורים קטן", emoji: "🎭", kind: "minor" });
  }

  // תענית אסתר: on Shabbat it is brought forward to the Thursday.
  const esther = at("adar", 13);
  if (esther) {
    add(dow(esther) === 6 ? addDaysISO(esther, -2) : esther, {
      id: `esther-${hy}`,
      title: "תענית אסתר",
      emoji: "🕯️",
      kind: "fast",
    });
  }
  add(at("adar", 14), { id: `purim-${hy}`, title: "פורים", emoji: "🎭", kind: "moed" });
  add(at("adar", 15), { id: `shushan-${hy}`, title: "שושן פורים", emoji: "🎭", kind: "moed" });

  // ---- ניסן ----
  add(at("nisan", 14), { id: `erev-pesach-${hy}`, title: "ערב פסח", emoji: "🍷", kind: "minor" });
  add(at("nisan", 15), { id: `pesach-${hy}`, title: "פסח", emoji: "🍷", kind: "chag" });
  for (let i = 16; i <= 20; i++) {
    add(at("nisan", i), {
      id: `pesach-hm-${i}-${hy}`,
      title: "חול המועד פסח",
      emoji: "🍷",
      kind: "moed",
    });
  }
  add(at("nisan", 21), { id: `pesach7-${hy}`, title: "שביעי של פסח", emoji: "🍷", kind: "chag" });

  // יום השואה: not adjacent to Shabbat — Friday moves back, Sunday moves on.
  const shoah = at("nisan", 27);
  if (shoah) {
    const d = dow(shoah);
    add(d === 5 ? addDaysISO(shoah, -1) : d === 0 ? addDaysISO(shoah, 1) : shoah, {
      id: `shoah-${hy}`,
      title: "יום הזיכרון לשואה ולגבורה",
      emoji: "🕯️",
      kind: "national",
    });
  }

  // יום העצמאות: moved off Friday and Shabbat, and off Monday since 2004 so the
  // memorial day before it does not touch Shabbat. יום הזיכרון is the day before.
  const atzmaut0 = at("iyar", 5);
  if (atzmaut0) {
    const d = dow(atzmaut0);
    const atzmaut =
      d === 6 ? addDaysISO(atzmaut0, -2) // Shabbat -> Thursday
        : d === 5 ? addDaysISO(atzmaut0, -1) // Friday -> Thursday
          : d === 1 ? addDaysISO(atzmaut0, 1) // Monday -> Tuesday
            : atzmaut0;
    add(addDaysISO(atzmaut, -1), {
      id: `zikaron-${hy}`,
      title: "יום הזיכרון לחללי מערכות ישראל",
      emoji: "🇮🇱",
      kind: "national",
    });
    add(atzmaut, { id: `atzmaut-${hy}`, title: "יום העצמאות", emoji: "🇮🇱", kind: "national" });
  }

  add(at("iyar", 18), { id: `lag-${hy}`, title: "ל״ג בעומר", emoji: "🔥", kind: "minor" });
  add(at("iyar", 28), { id: `yerushalayim-${hy}`, title: "יום ירושלים", emoji: "🇮🇱", kind: "national" });

  // ---- סיוון ואילך ----
  add(at("sivan", 6), { id: `shavuot-${hy}`, title: "שבועות", emoji: "🌾", kind: "chag" });

  const tamuz = at("tamuz", 17);
  if (tamuz) {
    add(dow(tamuz) === 6 ? addDaysISO(tamuz, 1) : tamuz, {
      id: `tamuz17-${hy}`,
      title: "צום י״ז בתמוז",
      emoji: "🕯️",
      kind: "fast",
    });
  }
  const av9 = at("av", 9);
  if (av9) {
    add(dow(av9) === 6 ? addDaysISO(av9, 1) : av9, {
      id: `av9-${hy}`,
      title: "תשעה באב",
      emoji: "🕯️",
      kind: "fast",
    });
  }
  add(at("av", 15), { id: `tubeav-${hy}`, title: "ט״ו באב", emoji: "🤍", kind: "minor" });
}

/** Index one Gregorian year: walk its days, then place that year's holidays. */
function buildGregorianYear(year: number) {
  if (builtYears.has(year)) return;
  builtYears.add(year);

  const lookup = new Map<string, string>(); // "hy:month:day" -> iso
  const byDay = new Map<string, string[]>(); // "month:day" -> isos (can be two)
  const years = new Set<number>();
  const d = new Date(year, 0, 1);
  while (d.getFullYear() === year) {
    const h = hebrewOf(d);
    if (h) {
      const iso = toISO(d);
      lookup.set(`${h.hy}:${h.hm}:${h.hd}`, iso);
      const k = `${h.hm}:${h.hd}`;
      byDay.set(k, [...(byDay.get(k) || []), iso]);
      years.add(h.hy);
    }
    d.setDate(d.getDate() + 1);
  }
  dayIndex.set(year, byDay);

  for (const hy of years) {
    buildHebrewYear(hy, (m, day) => lookup.get(`${hy}:${m}:${day}`));
  }
}

// ---- Hebrew numerals ----------------------------------------------------------
const GEMATRIA: Array<[number, string]> = [
  [400, "ת"], [300, "ש"], [200, "ר"], [100, "ק"],
  [90, "צ"], [80, "פ"], [70, "ע"], [60, "ס"], [50, "נ"], [40, "מ"], [30, "ל"], [20, "כ"], [10, "י"],
  [9, "ט"], [8, "ח"], [7, "ז"], [6, "ו"], [5, "ה"], [4, "ד"], [3, "ג"], [2, "ב"], [1, "א"],
];

/** 5787 → "תשפ״ז": thousands dropped, 15/16 written ט״ו/ט״ז, geresh marks added. */
export function hebrewNumeral(n: number): string {
  let rest = n % 1000;
  let out = "";
  for (const [v, l] of GEMATRIA) {
    // 15 and 16 are never written as י־ה / י־ו.
    if (rest === 15 || rest === 16) {
      out += rest === 15 ? "טו" : "טז";
      rest = 0;
      break;
    }
    while (rest >= v) {
      out += l;
      rest -= v;
    }
  }
  if (out.length === 1) return `${out}׳`;
  return `${out.slice(0, -1)}״${out.slice(-1)}`;
}

/** The current Hebrew year, as a notebook would print it: "תשפ״ז". */
export function hebrewYearLabel(iso: string): string {
  const h = hebrewDateOf(iso);
  return h ? hebrewNumeral(h.hy) : "";
}

// ---- Hebrew birthdays --------------------------------------------------------
/** The Hebrew date of an ISO date, or null if the browser cannot say. */
export function hebrewDateOf(iso: string): { hy: number; hm: string; hd: number } | null {
  return hebrewOf(fromISO(iso));
}

/**
 * Where a Hebrew birthday falls in one Gregorian year. Usually one date,
 * occasionally two (a short Hebrew year can repeat a date inside one January-
 * to-December), none if it slips to a neighbouring year.
 *
 * The edge cases follow the usual custom: born in Adar of an ordinary year →
 * Adar II in a leap year (ICU's "adar" is already that); born in Adar I → plain
 * Adar in an ordinary year; born on a 30th the month does not have this year →
 * the 1st of the next month.
 */
export function hebrewAnniversaries(birthISO: string, year: number): string[] {
  const b = hebrewDateOf(birthISO);
  if (!b) return [];
  buildGregorianYear(year);
  const idx = dayIndex.get(year);
  if (!idx) return [];
  const month = b.hm === "adar1" ? "adar1" : b.hm;
  let hits = idx.get(`${month}:${b.hd}`) || [];
  if (!hits.length && month === "adar1") hits = idx.get(`adar:${b.hd}`) || [];
  if (!hits.length && b.hd === 30) {
    hits = (idx.get(`${month}:29`) || []).map((iso) => addDaysISO(iso, 1));
  }
  return hits;
}

/** Years since birth, counted on the Hebrew calendar. */
export function hebrewAgeOn(birthISO: string, iso: string): number | undefined {
  const b = hebrewDateOf(birthISO);
  const n = hebrewDateOf(iso);
  if (!b || !n) return undefined;
  const age = n.hy - b.hy;
  return age > 0 && age < 130 ? age : undefined;
}

/** "י״ד בתשרי" of a birth date — shown in the editor. */
export function hebrewBirthLabel(birthISO: string): string {
  return hebrewDateLabel(birthISO);
}

/** The holidays falling on one date. Empty for most days. */
export function holidaysOn(iso: string): Holiday[] {
  const year = Number(iso.slice(0, 4));
  if (!year) return [];
  // A holiday can be placed by the neighbouring year's index (Hanukkah crossing
  // New Year, for one), so make sure both sides of a boundary exist.
  buildGregorianYear(year);
  if (iso.slice(5) <= "01-10") buildGregorianYear(year - 1);
  if (iso.slice(5) >= "12-20") buildGregorianYear(year + 1);
  return byIso.get(iso) || [];
}

/** True when the date carries anything at all — used by the small views. */
export function hasHoliday(iso: string): boolean {
  return holidaysOn(iso).length > 0;
}

/** The colour a holiday is drawn in, by what kind of day it is. */
export const HOLIDAY_COLOR: Record<HolidayKind, string> = {
  chag: "#fbbf24",
  moed: "#34d399",
  fast: "#94a3b8",
  national: "#60a5fa",
  minor: "#c084fc",
};
