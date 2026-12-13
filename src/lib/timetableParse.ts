// ---------------------------------------------------------------------------
// Pasting a timetable in as text.
//
// People have their timetable somewhere already — a university page, a
// spreadsheet, a WhatsApp message, the text this app itself copies. Rather than
// one strict format, this reads what those look like:
//
//   1. Day headings with classes under them        יום ראשון
//                                                   10:00-12:00 תקשורת אופטית
//   2. One class per line, day included             ראשון 10-12 תקשורת אופטית (הרצאה) בניין 604
//   3. Fields split by | , or tab                   ראשון | 10:00–12:00 | תקשורת אופטית | הרצאה | בניין 604
//   4. A grid copied from a table: days across the top, hours down the side;
//      the same name in consecutive hours is one class.
//
// Anything it cannot read is returned as `skipped`, so the preview can show it.
// ---------------------------------------------------------------------------
import type { ClassKind } from "./types";

export interface ParsedClass {
  title: string;
  kind: ClassKind;
  day: number;
  start: string;
  end: string;
  location?: string;
  teacher?: string;
}

export interface ParseResult {
  classes: ParsedClass[];
  skipped: string[];
}

const HEB = "֐-׿";
const DAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
const LETTERS = ["א", "ב", "ג", "ד", "ה", "ו", "ש"];
const EN = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

const DAY_WORD = new RegExp(
  `(?<![${HEB}])(?:יום\\s*)?(${DAYS.join("|")})(?![${HEB}])`,
);
const DAY_LETTER = new RegExp(`(?<![${HEB}])(?:יום\\s*)?([אבגדהוש])\\s*['׳'](?![${HEB}])`);
const DAY_EN = /\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/i;
const TIME = /(\d{1,2})(?:[:.](\d{2}))?\s*[-–—−~עד]+\s*(\d{1,2})(?:[:.](\d{2}))?/;
const LOCATION = new RegExp(
  `(?:📍\\s*)?(?:בניין|בנין|חדר|כיתה|אולם|קומה)\\s*[\\w${HEB}\\d"״'׳\\-/.]*\\d[\\w${HEB}\\d"״'׳\\-/.]*(?:\\s*[,/]?\\s*(?:חדר|כיתה|אולם)\\s*[\\w\\d]+)?`,
);
const TEACHER = new RegExp(
  `(?:ד["״]ר|דר['׳]|פרופ['׳]?|פרופסור|מרצה\\s*:)\\s*[${HEB}A-Za-z'׳"״\\-]+(?:\\s+[${HEB}A-Za-z'׳"״\\-]+)?`,
);

function dayOf(s: string): number | undefined {
  const w = s.match(DAY_WORD);
  if (w) return DAYS.indexOf(w[1]);
  const l = s.match(DAY_LETTER);
  if (l) return LETTERS.indexOf(l[1]);
  const e = s.match(DAY_EN);
  if (e) return EN.indexOf(e[1].slice(0, 3).toLowerCase());
  return undefined;
}

function stripDay(s: string): string {
  return s.replace(DAY_WORD, " ").replace(DAY_LETTER, " ").replace(DAY_EN, " ");
}

const pad = (n: number) => String(n).padStart(2, "0");

function timeOf(s: string): { start: string; end: string } | undefined {
  const m = s.match(TIME);
  if (!m) return undefined;
  let [sh, sm, eh, em] = [Number(m[1]), Number(m[2] ?? 0), Number(m[3]), Number(m[4] ?? 0)];
  if (sh > 23 || eh > 24 || sm > 59 || em > 59) return undefined;
  // Pasted out of a right-to-left page the range can come reversed.
  if (eh * 60 + em < sh * 60 + sm) [sh, sm, eh, em] = [eh, em, sh, sm];
  if (eh * 60 + em === sh * 60 + sm) return undefined;
  return { start: `${pad(sh)}:${pad(sm)}`, end: `${pad(eh)}:${pad(em)}` };
}

function kindOf(s: string): ClassKind | undefined {
  if (/תרגול|תרגיל/.test(s)) return "exercise";
  if (/מעבדה|מעבדת/.test(s) && !/מעבדה\s*\d/.test(s)) return "lab";
  if (/פגישה/.test(s)) return "meeting";
  if (/הרצאה|שיעור/.test(s)) return "lecture";
  if (/סמינר|סדנה|סדנא/.test(s)) return "other";
  return undefined;
}

const TYPE_ONLY = /^(הרצאה|תרגול|תרגיל|מעבדה|פגישה|סמינר|סדנה|אחר|שיעור)$/;

const clean = (s: string) =>
  s
    .replace(/^[\s•·*\-–—|,:;📅🎓✏️🔬🤝📚▪️◾️►]+/u, "")
    .replace(/[\s•·*\-–—|,:;]+$/u, "")
    .replace(/\s{2,}/g, " ")
    .trim();

/** One class out of one piece of text (a line, or a line minus its day). */
function classFrom(line: string, day: number): ParsedClass | undefined {
  const time = timeOf(line);
  if (!time) return undefined;
  let rest = stripDay(line).replace(TIME, " ");
  let kind = kindOf(rest);
  let location: string | undefined;
  let teacher: string | undefined;

  // Fields split by | or tab (our own export, spreadsheets): read them by role.
  const fields = rest.split(/\s*[|\t]\s*/).map(clean).filter(Boolean);
  if (fields.length > 1) {
    const title: string[] = [];
    for (const f of fields) {
      if (TYPE_ONLY.test(f)) kind = kindOf(f) ?? kind;
      else if (!location && LOCATION.test(f)) location = f.replace(/^📍\s*/, "");
      else if (!teacher && TEACHER.test(f)) teacher = f;
      else if (title.length === 0) title.push(f);
      else if (!location && /\d/.test(f)) location = f;
      else if (!teacher) teacher = f;
    }
    if (!title.length) return undefined;
    return { title: title[0], kind: kind ?? "lecture", day, ...time, location, teacher };
  }

  // Free text: lift out the location, the lecturer and a "(type)".
  const loc = rest.match(LOCATION);
  if (loc) {
    location = clean(loc[0].replace(/^📍\s*/, ""));
    rest = rest.replace(loc[0], " ");
  }
  const t = rest.match(TEACHER);
  if (t) {
    teacher = clean(t[0].replace(/^מרצה\s*:\s*/, ""));
    rest = rest.replace(t[0], " ");
  }
  rest = rest.replace(/\(([^)]*)\)/g, (all, inner: string) => {
    const k = kindOf(inner);
    if (k && TYPE_ONLY.test(inner.trim())) {
      kind = k;
      return " ";
    }
    return all;
  });
  const title = clean(rest.replace(/,/g, " "));
  if (!title) return undefined;
  return { title, kind: kind ?? "lecture", day, ...time, location, teacher };
}

/** A grid copied from a table: days across the first row, hours down the side. */
function parseGrid(rows: string[][]): ParseResult | undefined {
  const head = rows[0].map((c) => dayOf(c));
  const dayCols = head.map((d, i) => (d === undefined ? -1 : i)).filter((i) => i >= 0);
  if (dayCols.length < 2) return undefined;

  const classes: ParsedClass[] = [];
  const skipped: string[] = [];
  for (const col of dayCols) {
    const day = head[col] as number;
    let open: { title: string; start: string; end: string } | undefined;
    const close = () => {
      if (open) {
        const kind = kindOf(open.title) ?? "lecture";
        classes.push({ title: clean(open.title), kind, day, start: open.start, end: open.end });
      }
      open = undefined;
    };
    for (const row of rows.slice(1)) {
      const slot = timeOf(row.find((c) => timeOf(c)) ?? "");
      if (!slot) continue;
      const text = clean(row[col] ?? "");
      if (!text || /^חופשי$/.test(text)) {
        close();
        continue;
      }
      if (open && open.title === text && open.end === slot.start) open.end = slot.end;
      else {
        close();
        open = { title: text, ...slot };
      }
    }
    close();
  }
  return { classes, skipped };
}

export function parseTimetable(input: string): ParseResult {
  const lines = input
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.replace(/‏|‎/g, ""))
    .filter((l) => l.trim());

  // A table pasted from a spreadsheet arrives tab-separated.
  const grid = lines.map((l) => l.split("\t"));
  if (grid.length > 1 && grid[0].length > 2) {
    const g = parseGrid(grid);
    if (g && g.classes.length) return g;
  }

  const classes: ParsedClass[] = [];
  const skipped: string[] = [];
  let currentDay: number | undefined;

  for (const raw of lines) {
    const line = raw.trim();
    const day = dayOf(line);
    const hasTime = !!timeOf(line);

    if (day !== undefined && !hasTime) {
      currentDay = day; // a heading: "יום ראשון", "📅 ראשון:"
      continue;
    }
    if (!hasTime) {
      // Titles and totals ("🎓 סמסטר א׳", "סה״כ: …") are not classes.
      if (!/^(🎓|סה["״]כ|\(|סמסטר)/.test(line)) skipped.push(line);
      continue;
    }
    const d = day ?? currentDay;
    if (d === undefined) {
      skipped.push(line);
      continue;
    }
    const c = classFrom(line, d);
    if (c) classes.push(c);
    else skipped.push(line);
  }
  return { classes, skipped };
}
