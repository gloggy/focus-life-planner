import { useEffect, useState, useSyncExternalStore } from "react";
import {
  digestState,
  isDigestDone,
  loadDigestMemory,
  markDigestSeen,
  onDigestChange,
  refreshDigest,
  saveDigestMemory,
  setDigestKey,
  toggleDigestDone,
  type Digest,
  type DigestCourse,
  type DigestFolder,
  type DigestLine,
  type DigestMemory,
} from "../lib/digest";
import { relativeDay, toISO } from "../lib/util";
import { Sheet } from "./Sheet";
import { Collapsible, ConfirmButton, Field, SectionTitle, useToast } from "./ui";
import { IconCheck } from "./icons";

function useDigest() {
  return useSyncExternalStore(onDigestChange, digestState, digestState);
}

/** A report arrived that has not been opened yet. */
export function useDigestFresh(): boolean {
  const { key, digest, seenAt } = useDigest();
  return !!key && !!digest && (digest.receivedAt ?? 0) > seenAt;
}

function when(d: Digest): string {
  if (d.receivedAt) {
    const t = new Date(d.receivedAt);
    return `${relativeDay(toISO(t))} · ${String(t.getHours()).padStart(2, "0")}:${String(
      t.getMinutes(),
    ).padStart(2, "0")}`;
  }
  return d.date ?? "";
}

/**
 * 📧 דוח הבוקר on the home screen — the headline only, with a dot until it is
 * opened; the full report (course by course) opens in a sheet.
 */
export function DigestCard() {
  const { key, digest, seenAt } = useDigest();
  const [open, setOpen] = useState(false);
  if (!key || !digest) return null;
  const fresh = (digest.receivedAt ?? 0) > seenAt;
  const items = digestItems(digest);
  const doneCount = items.filter(isDigestDone).length;

  return (
    <>
      <button
        className={`digest-card ${fresh ? "fresh" : ""}`}
        onClick={() => {
          setOpen(true);
          markDigestSeen();
        }}
      >
        {/* The pilot's layout: a label line, the headline, three small facts. */}
        <span className="digest-top">
          <span className="digest-label">דוח הבוקר · {when(digest)}</span>
          {fresh && <span className="digest-new">חדש</span>}
        </span>
        <span className="digest-headline">{digest.headline}</span>
        <span className="digest-facts">
          <span>{digest.courses.filter((c) => folderOf(c.folder, c.name) === "לימודים" && !isSummary(c)).length} קורסים</span>
          {items.length > 0 && <span>{items.length - doneCount} משימות פתוחות</span>}
          {items.length > 0 && (
            <span>
              {doneCount}/{items.length} בוצעו
            </span>
          )}
        </span>
      </button>
      {open && <DigestSheet digest={digest} onClose={() => setOpen(false)} />}
    </>
  );
}

// ---- the report's shape on screen ------------------------------------------------
// 🆕 חדש on top, then ✅ מה צריך לעשות, then 📁 the folders (לימודים with every
// course inside, פרויקטים, כללי). v2 reports say outright what is new and what
// is open; older ones are read from their 🆕 marks and per-course to-dos.

type Folder = DigestFolder;

const FOLDERS: Array<{ id: Folder; icon: string; color: string }> = [
  { id: "לימודים", icon: "🎓", color: "#60a5fa" },
  { id: "פרויקטים", icon: "🚀", color: "#a78bfa" },
  { id: "כללי", icon: "📌", color: "#8b93b5" },
];

function folderOf(folder?: string, name?: string): Folder {
  if (folder === "לימודים" || folder === "פרויקטים" || folder === "כללי") return folder;
  if (name && /כללי|מנהלה|אחר/.test(name)) return "כללי";
  if (name && /פרויקט|מחקר|מדר/.test(name)) return "פרויקטים";
  return "לימודים";
}

const NEW_MARK = /^\s*🆕\s*/;
const isNew = (t: string) => NEW_MARK.test(t);
const stripNew = (t: string) => t.replace(NEW_MARK, "");

/** The weekly-summary card is its own block, not a course. */
const isSummary = (c: DigestCourse) => c.name.includes("סיכום שבועי");

/** A card's name as a chip — but not the catch-all "כללי" card. */
const chipOf = (c: DigestCourse) => (folderOf(c.folder, c.name) === "כללי" ? undefined : c.name);

interface Line {
  text: string;
  folder: Folder;
  course?: string;
  when?: string;
  date?: string;
  /** What a tick stores — the agent matches it by meaning next morning. */
  key: string;
}

function lineOf(l: DigestLine): Line {
  const text = stripNew(l.text);
  const course = l.course && folderOf(l.folder, l.course) !== "כללי" ? l.course : undefined;
  return {
    text,
    folder: folderOf(l.folder, l.course),
    course,
    when: l.when,
    date: l.date,
    key: course ? `${course}: ${text}` : text,
  };
}

function newLines(d: Digest): Line[] {
  if (d.new) return d.new.map(lineOf);
  const out: Line[] = [];
  for (const c of d.courses) {
    if (isSummary(c)) continue;
    for (const u of c.updates ?? []) {
      if (!isNew(u)) continue;
      const text = stripNew(u);
      out.push({ text, folder: folderOf(c.folder, c.name), course: chipOf(c), key: text });
    }
  }
  return out;
}

function todoLines(d: Digest): Line[] {
  if (d.todo) {
    return d.todo
      .map(lineOf)
      .sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"));
  }
  // An older report: each course's to-dos, ticked by their exact text as before.
  const out: Line[] = [];
  for (const c of d.courses) {
    if (isSummary(c)) continue;
    for (const t of c.todo ?? []) {
      out.push({ text: stripNew(t), folder: folderOf(c.folder, c.name), course: chipOf(c), key: t });
    }
  }
  if (!out.length) {
    for (const t of d.tasks ?? []) out.push({ text: stripNew(t), folder: "לימודים", key: t });
  }
  return out;
}

/** Everything in a report that can be ticked off. */
function digestItems(d: Digest): string[] {
  return todoLines(d).map((l) => l.key);
}

/** Due within a week (or overdue) — the date turns amber. */
function soon(iso?: string): boolean {
  if (!iso) return false;
  const days = (new Date(iso + "T12:00:00").getTime() - Date.now()) / 86_400_000;
  return days < 7;
}

function Chip({ name, color }: { name?: string; color?: string }) {
  if (!name) return null;
  return (
    <span className="dg-chip" style={{ ["--c" as string]: color ?? "var(--area-none)" }}>
      {name}
    </span>
  );
}

/** One thing to do — the whole row is the tap target. */
function TodoRow({ line, color }: { line: Line; color?: string }) {
  useDigest(); // re-render on ticks
  const on = isDigestDone(line.key);
  return (
    <li>
      <button
        className={`digest-check ${on ? "done" : ""}`}
        style={{ ["--dc" as string]: color ?? "var(--accent)" }}
        onClick={() => toggleDigestDone(line.key)}
        role="checkbox"
        aria-checked={on}
      >
        <span className="dc-box" aria-hidden>
          <IconCheck size={13} />
        </span>
        <span className="dc-text">
          <Chip name={line.course} color={color} />
          {line.text}
        </span>
        {line.when && <span className={`dg-date ${soon(line.date) ? "soon" : ""}`}>{line.when}</span>}
      </button>
    </li>
  );
}

/** A small divider with the folder's name, inside 🆕 חדש and ✅ מה צריך לעשות. */
function FolderLabel({ f }: { f: (typeof FOLDERS)[number] }) {
  return (
    <span className="dg-flabel">
      {f.icon} {f.id}
      <i aria-hidden />
    </span>
  );
}

const NEW_SHOWN = 6;

function NewSection({ lines, colorOf }: { lines: Line[]; colorOf: (n?: string) => string | undefined }) {
  const [all, setAll] = useState(false);
  if (!lines.length) return null;
  let left = all ? Infinity : NEW_SHOWN;
  return (
    <section className="dg-sec dg-new">
      <div className="dg-sec-h">
        <b>🆕 חדש</b>
        <span className="dg-count">{lines.length}</span>
      </div>
      {FOLDERS.map((f) => {
        const mine = lines.filter((l) => l.folder === f.id);
        if (!mine.length || left <= 0) return null;
        const shown = mine.slice(0, left);
        left -= shown.length;
        return (
          <div key={f.id}>
            <FolderLabel f={f} />
            <ul className="dg-new-list">
              {shown.map((l, i) => (
                <li key={i}>
                  <Chip name={l.course} color={colorOf(l.course)} />
                  {l.text}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {!all && lines.length > NEW_SHOWN && (
        <button className="link-btn tiny dg-more" onClick={() => setAll(true)}>
          ועוד {lines.length - NEW_SHOWN} · הצג הכל
        </button>
      )}
    </section>
  );
}

function TodoSection({ lines, colorOf }: { lines: Line[]; colorOf: (n?: string) => string | undefined }) {
  useDigest();
  const open = lines.filter((l) => !isDigestDone(l.key)).length;
  return (
    <section className="dg-sec dg-todo">
      <div className="dg-sec-h">
        <b>✅ מה צריך לעשות</b>
        <span className="dg-count">{open ? `${open} פתוחות` : "הכל בוצע"}</span>
      </div>
      {FOLDERS.map((f) => {
        const mine = lines.filter((l) => l.folder === f.id);
        return (
          <div key={f.id}>
            <FolderLabel f={f} />
            {mine.length ? (
              <ul className="digest-todo">
                {mine.map((l, i) => (
                  <TodoRow key={i} line={l} color={colorOf(l.course) ?? f.color} />
                ))}
              </ul>
            ) : (
              <p className="tiny faint dg-empty">אין משימות פתוחות</p>
            )}
          </div>
        );
      })}
    </section>
  );
}

/** The course's standing basics — folded away until asked for. */
function CourseInfo({ info }: { info: string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`course-info ${open ? "open" : ""}`}>
      <button className="course-info-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>ℹ️ על הקורס</span>
        <span className="course-info-chev" aria-hidden>
          ‹
        </span>
      </button>
      {open && (
        <ul>
          {info.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A course (or project) inside its folder — a single line until tapped. */
function CourseCard({ c, color, fresh }: { c: DigestCourse; color: string; fresh: number }) {
  const [open, setOpen] = useState(false);
  const next = c.deadlines?.[0];
  return (
    <div className={`dg-course ${open ? "open" : ""}`} style={{ ["--c" as string]: color }}>
      <button className="dg-course-h" onClick={() => setOpen(!open)} aria-expanded={open}>
        <b>{c.name}</b>
        {fresh > 0 && <span className="dg-pill new">{fresh} חדש</span>}
        {!open && next && <span className="dg-pill">{next.when.split(" ").slice(0, 2).join(" ")}</span>}
        <span className="dg-chev" aria-hidden>
          ‹
        </span>
      </button>
      {open && (
        <div className="dg-course-b">
          {c.status && <p className="small muted">{c.status}</p>}
          {(c.deadlines?.length ?? 0) > 0 && (
            <ul className="digest-deadlines">
              {c.deadlines!.map((d, j) => (
                <li key={j}>
                  <span className="digest-when">{d.when}</span> {d.what}
                </li>
              ))}
            </ul>
          )}
          {(c.updates?.length ?? 0) > 0 && (
            <ul>
              {c.updates!.map((u, j) => (
                <li key={j}>{u}</li>
              ))}
            </ul>
          )}
          {(c.info?.length ?? 0) > 0 && <CourseInfo info={c.info!} />}
        </div>
      )}
    </div>
  );
}

function FolderBox({
  f,
  cards,
  colors,
  newCount,
  openCount,
  other,
}: {
  f: (typeof FOLDERS)[number];
  cards: DigestCourse[];
  colors: Map<string, string>;
  newCount: (c: DigestCourse) => number;
  openCount: number;
  other?: string[];
}) {
  const [open, setOpen] = useState(f.id === "לימודים");
  const fresh = cards.reduce((n, c) => n + newCount(c), 0);
  const facts = [
    f.id === "לימודים" ? `${cards.length} קורסים` : "",
    f.id === "פרויקטים" && cards.length ? `${cards.length} פרויקטים` : "",
    openCount ? `${openCount} משימות` : "",
    fresh ? `${fresh} חדשים` : "",
  ].filter(Boolean);
  // "כללי" is one catch-all card: show its lines straight in the folder.
  const flat = f.id === "כללי";
  return (
    <div className={`dg-folder ${open ? "open" : ""}`} style={{ ["--c" as string]: f.color }}>
      <button className="dg-folder-h" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="dg-ficon" aria-hidden>
          {f.icon}
        </span>
        <span className="grow">
          <b>{f.id}</b>
          <span className="tiny faint">{facts.length ? facts.join(" · ") : "אין עדכונים"}</span>
        </span>
        <span className="dg-chev" aria-hidden>
          ‹
        </span>
      </button>
      {open && (
        <div className="dg-folder-b">
          {flat
            ? cards.map((c, i) => (
                <div className="dg-general" key={i}>
                  {c.status && <p className="small muted">{c.status}</p>}
                  {(c.deadlines?.length ?? 0) > 0 && (
                    <ul className="digest-deadlines">
                      {c.deadlines!.map((d, j) => (
                        <li key={j}>
                          <span className="digest-when">{d.when}</span> {d.what}
                        </li>
                      ))}
                    </ul>
                  )}
                  {[...(c.updates ?? []), ...(c.info ?? [])].length > 0 && (
                    <ul>
                      {[...(c.updates ?? []), ...(c.info ?? [])].map((u, j) => (
                        <li key={j}>{u}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))
            : cards.map((c, i) => (
                <CourseCard key={i} c={c} color={colors.get(c.name)!} fresh={newCount(c)} />
              ))}
          {(other?.length ?? 0) > 0 && (
            <div className="dg-general">
              <span className="tiny faint">📬 עוד במייל</span>
              <ul>
                {other!.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            </div>
          )}
          {!cards.length && !(other?.length ?? 0) && (
            <p className="tiny faint dg-empty">אין עדכונים במייל</p>
          )}
        </div>
      )}
    </div>
  );
}

/** Clearly different hues — neighbours in the report should never look alike. */
const COURSE_COLORS = [
  "#60a5fa",
  "#f472b6",
  "#34d399",
  "#fb923c",
  "#a78bfa",
  "#facc15",
  "#22d3ee",
  "#f87171",
  "#a3e635",
  "#e879f9",
  "#2dd4bf",
  "#fbbf24",
];

/**
 * A colour per course, from its name — so a course keeps its colour from one
 * morning to the next — and never the same colour twice in one report.
 */
function courseColors(names: string[]): string[] {
  const taken = new Set<number>();
  return names.map((name) => {
    let h = 0;
    for (const ch of name.replace(/\s+/g, "")) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    let i = h % COURSE_COLORS.length;
    for (let n = 0; n < COURSE_COLORS.length && taken.has(i); n++) {
      i = (i + 1) % COURSE_COLORS.length;
    }
    taken.add(i);
    return COURSE_COLORS[i];
  });
}

function DigestSheet({ digest, onClose }: { digest: Digest; onClose: () => void }) {
  const cards = digest.courses.filter((c) => !isSummary(c));
  const summary = digest.courses.find(isSummary);
  const palette = courseColors(cards.map((c) => c.name));
  const colors = new Map(cards.map((c, i) => [c.name, palette[i]]));
  const colorOf = (name?: string) => (name ? colors.get(name) : undefined);
  const fresh = newLines(digest);
  const todo = todoLines(digest);
  const newCount = (c: DigestCourse) =>
    digest.new
      ? fresh.filter((l) => l.course === c.name).length
      : (c.updates ?? []).filter(isNew).length;

  return (
    <Sheet title="📧 דוח הבוקר" onClose={onClose} autoFocus={false}>
      <p className="digest-lead">{digest.headline}</p>
      <span className="tiny faint">{when(digest)}</span>

      <NewSection lines={fresh} colorOf={colorOf} />
      <TodoSection lines={todo} colorOf={colorOf} />

      {summary && (
        <div className="digest-block course" style={{ ["--c" as string]: "#facc15" }}>
          <b className="digest-course-name">{summary.name}</b>
          {summary.status && <p className="small muted">{summary.status}</p>}
          {(summary.deadlines?.length ?? 0) > 0 && (
            <ul className="digest-deadlines">
              {summary.deadlines!.map((d, j) => (
                <li key={j}>
                  <span className="digest-when">{d.when}</span> {d.what}
                </li>
              ))}
            </ul>
          )}
          {[...(summary.updates ?? []), ...(summary.todo ?? []), ...(summary.info ?? [])].length >
            0 && (
            <ul>
              {[...(summary.updates ?? []), ...(summary.todo ?? []), ...(summary.info ?? [])].map(
                (u, j) => (
                  <li key={j}>{u}</li>
                ),
              )}
            </ul>
          )}
        </div>
      )}

      <div className="dg-sec-h dg-folders-h">
        <b>📁 תיקיות</b>
        <span className="tiny faint">כל הפרטים, לפי תחום</span>
      </div>
      {FOLDERS.map((f) => (
        <FolderBox
          key={f.id}
          f={f}
          cards={cards.filter((c) => folderOf(c.folder, c.name) === f.id)}
          colors={colors}
          newCount={newCount}
          openCount={todo.filter((l) => l.folder === f.id && !isDigestDone(l.key)).length}
          other={f.id === "כללי" ? digest.other : undefined}
        />
      ))}

      {/* Steer tomorrow's report from right where today's is read. */}
      <Collapsible label="🧠 הנחיות לסוכן">
        <AgentMemory />
      </Collapsible>
    </Sheet>
  );
}

/** הגדרות: connect this phone to the morning report with the personal key. */
export function DigestSettings() {
  const toast = useToast();
  const { key, digest } = useDigest();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  const connect = async () => {
    const k = text.trim();
    if (!k) return;
    setBusy(true);
    setDigestKey(k);
    const err = await refreshDigest();
    setBusy(false);
    if (err && err !== "עוד לא הגיע דוח") {
      setDigestKey(null);
      toast.show(err, "⚠️");
      return;
    }
    setText("");
    toast.show(err ? "מחובר — הדוח יופיע כשיגיע" : "מחובר! הדוח בבית", "📧");
  };

  return (
    <>
      <SectionTitle title="📧 דוח הבוקר מהמייל" />
      <div className="card stack">
        {key ? (
          <>
            <p className="small">
              ✅ מחובר. {digest ? `הדוח האחרון: ${when(digest)}` : "עוד לא הגיע דוח."}
            </p>
            <div className="row" style={{ gap: 8 }}>
              <button
                className="btn ghost grow"
                onClick={async () => {
                  const err = await refreshDigest();
                  toast.show(err ?? "עודכן", err ? "⚠️" : "📧");
                }}
              >
                🔄 בדיקה עכשיו
              </button>
              <ConfirmButton
                label="ניתוק"
                confirmLabel="לנתק?"
                className="btn danger"
                onConfirm={() => setDigestKey(null)}
              />
            </div>
            {/* The code stays out of backup files, so a new phone needs it pasted. */}
            <button
              className="btn ghost block"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(key);
                  toast.show("הקוד הועתק — הדביקו אותו בטלפון החדש", "📋");
                } catch {
                  toast.show("ההעתקה נחסמה בדפדפן", "⚠️");
                }
              }}
            >
              📋 העתקת הקוד לטלפון נוסף
            </button>
            <AgentMemory />
          </>
        ) : (
          <>
            <p className="small muted">
              סוכן בענן קורא את המייל כל בוקר וכותב כאן דוח על הקורסים והמשימות. מדביקים את
              הקוד האישי פעם אחת — בלי הקוד אין דוח, ואף אחד אחר לא יכול לקרוא אותו.
            </p>
            <Field label="קוד אישי">
              <input
                className="input"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="הדבקת הקוד"
                dir="ltr"
                autoComplete="off"
                spellCheck={false}
              />
            </Field>
            <button className="btn primary block" onClick={connect} disabled={!text.trim() || busy}>
              {busy ? "מתחבר…" : "חיבור"}
            </button>
          </>
        )}
      </div>
    </>
  );
}

/**
 * 🧠 הנחיות לסוכן — what the morning agent reads before every report.
 * Instructions are written here; notes arrive from "תזכור ש…" in a morning's
 * chat and can be removed here; the agent's own running picture is read-only.
 */
function AgentMemory() {
  const toast = useToast();
  const [mem, setMem] = useState<DigestMemory | null>(null);
  const [text, setText] = useState("");
  const [profile, setProfile] = useState("");
  const [editProfile, setEditProfile] = useState(false);
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadDigestMemory()
      .then((m) => {
        setMem(m);
        setText(m.instructions ?? "");
        setProfile(m.profile ?? "");
      })
      .catch(() => setError(true));
  }, []);

  if (error) return <p className="tiny faint">אין חיבור לזיכרון של הסוכן כרגע.</p>;
  if (!mem) return <p className="tiny faint">טוען את הזיכרון של הסוכן…</p>;

  const dirty = text.trim() !== (mem.instructions ?? "").trim();
  const notes = mem.notes ?? [];

  const save = async (
    patch: { instructions?: string; notes?: string[]; profile?: string },
    msg: string,
  ) => {
    setSaving(true);
    try {
      const next = await saveDigestMemory(patch);
      setMem(next);
      toast.show(msg, "🧠");
    } catch {
      toast.show("השמירה נכשלה — נסו שוב", "⚠️");
    }
    setSaving(false);
  };

  return (
    <div className="stack agent-memory" style={{ gap: 10 }}>
      <Field label="🧠 הנחיות לסוכן" hint="נקרא בכל בוקר לפני הדוח">
        <textarea
          className="textarea"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={
            "למשל:\n• VLSI הוא הקורס הכי חשוב לי\n• את קוונטים 1 סיימתי — להתעלם\n• בכל יום ה׳ להזכיר את פרויקט הגמר"
          }
          style={{ minHeight: 110 }}
        />
      </Field>
      {dirty && (
        <button
          className="btn primary block"
          disabled={saving}
          onClick={() => save({ instructions: text.trim() }, "נשמר — ייכנס לתוקף בדוח הבא")}
        >
          שמירת ההנחיות
        </button>
      )}

      {notes.length > 0 && (
        <div className="stack" style={{ gap: 6 }}>
          <span className="tiny faint">📌 דברים שביקשת שיזכור</span>
          {notes.map((n, i) => (
            <div className="agent-note" key={i}>
              <span className="grow">{n}</span>
              <button
                className="link-btn"
                aria-label="מחיקה"
                disabled={saving}
                onClick={() =>
                  save({ notes: notes.filter((_, j) => j !== i) }, "הוסר מהזיכרון")
                }
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      {/* The agent's own organised picture of you — built from everything above. */}
      <div className="agent-profile">
        <div className="row between">
          <span className="tiny faint">📄 מה הסוכן יודע עליי</span>
          {mem.profile && !editProfile && (
            <button className="link-btn tiny" onClick={() => setEditProfile(true)}>
              תיקון
            </button>
          )}
        </div>
        {editProfile ? (
          <>
            <textarea
              className="textarea"
              value={profile}
              onChange={(e) => setProfile(e.target.value)}
              style={{ minHeight: 180 }}
            />
            <div className="row" style={{ gap: 8 }}>
              <button
                className="btn ghost grow"
                onClick={() => {
                  setProfile(mem.profile ?? "");
                  setEditProfile(false);
                }}
              >
                ביטול
              </button>
              <button
                className="btn primary grow"
                disabled={saving}
                onClick={async () => {
                  await save({ profile: profile.trim() }, "התיקון נשמר");
                  setEditProfile(false);
                }}
              >
                שמירה
              </button>
            </div>
          </>
        ) : mem.profile ? (
          <p className="small" style={{ whiteSpace: "pre-wrap", lineHeight: 1.6 }}>
            {mem.profile}
          </p>
        ) : (
          <p className="tiny faint">
            עוד ריק — הסוכן יבנה את הקובץ מהבוקר הבא, ויעדכן אותו בכל פעם שתיתן לו הנחיה.
          </p>
        )}
      </div>

      {mem.state && (
        <Collapsible label="👀 מה הסוכן זוכר מהבוקר האחרון">
          <p className="small muted" style={{ whiteSpace: "pre-wrap", lineHeight: 1.6 }}>
            {mem.state}
          </p>
        </Collapsible>
      )}

      <p className="tiny faint">
        💬 אפשר גם לכתוב בצ׳אט של הדוח בבוקר ״תזכור ש…״ — זה יישמר כאן.
      </p>
    </div>
  );
}
