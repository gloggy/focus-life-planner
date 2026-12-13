import { useMemo, useState } from "react";
import { actions, useData } from "../lib/store";
import { navigate } from "../lib/router";
import type { Goal, GoalHorizon, Task, TrackItem } from "../lib/types";
import { relativeDay, toISO } from "../lib/util";
import { Sheet } from "./Sheet";
import { ConfirmButton, Empty, useToast } from "./ui";
import { tasksInFolder } from "./MissionFolders";
import { IconSearch } from "./icons";

/**
 * What got done — the closable screens behind "שטופלו", "הושלמו" and "הושגו".
 *
 * They exist because finished things used to either vanish or clutter the list
 * they were finished in. Here they are grouped by the day they were done, can
 * be searched, and anything ticked by mistake can be brought straight back.
 */

interface DayGroup<T> {
  day: string;
  items: T[];
}

/** Newest day first; items inside a day newest first. */
function byDay<T>(items: T[], at: (x: T) => number | undefined): DayGroup<T>[] {
  const sorted = [...items].sort((a, b) => (at(b) || 0) - (at(a) || 0));
  const out: DayGroup<T>[] = [];
  for (const it of sorted) {
    const ts = at(it);
    const day = ts ? toISO(new Date(ts)) : "";
    const last = out[out.length - 1];
    if (last && last.day === day) last.items.push(it);
    else out.push({ day, items: [it] });
  }
  return out;
}

function time(ts?: number): string {
  if (!ts) return "";
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function Search({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="quick-add">
      <IconSearch size={18} />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder="חיפוש…" />
    </div>
  );
}

// ---- missions ----------------------------------------------------------------
export function DoneTasksSheet({
  folderId,
  title = "משימות שהושלמו",
  onClose,
}: {
  /** A folder (area id, "all", "none"). Omitted = everything. */
  folderId?: string;
  title?: string;
  onClose: () => void;
}) {
  const data = useData();
  const toast = useToast();
  const [q, setQ] = useState("");

  const done = useMemo(() => {
    const pool = folderId ? tasksInFolder(data.tasks, data.areas, folderId) : data.tasks;
    const needle = q.trim().toLowerCase();
    return pool.filter(
      (t) => t.done && (!needle || `${t.title} ${t.notes || ""}`.toLowerCase().includes(needle)),
    );
  }, [data.tasks, data.areas, folderId, q]);

  const groups = byDay<Task>(done, (t) => t.completedAt);

  return (
    <Sheet title={`✅ ${title}`} onClose={onClose} autoFocus={false}>
      {done.length > 6 || q ? <Search value={q} onChange={setQ} /> : null}
      {done.length === 0 ? (
        <Empty emoji="✅" title="עוד אין כאן כלום" text="כל משימה שמסמנים ✓ מגיעה לכאן, לפי היום שבו נגמרה." />
      ) : (
        groups.map((g) => (
          <div className="done-day" key={g.day}>
            <div className="done-day-head">
              <span>{g.day ? relativeDay(g.day) : "בלי תאריך"}</span>
              <span className="tiny faint">{g.items.length}</span>
            </div>
            {g.items.map((t) => {
              const area = data.areas.find((a) => a.id === t.areaId);
              return (
                <div
                  className={`done-row ${area ? "topic" : ""}`}
                  key={t.id}
                  style={{ ["--area" as string]: area?.color ?? "var(--area-none)" }}
                >
                  <span className="done-tick">✓</span>
                  <span className="grow" style={{ minWidth: 0 }}>
                    <span className="done-title">{t.title}</span>
                    <span className="tiny faint" style={{ display: "block" }}>
                      {time(t.completedAt)}
                      {area ? ` · ${area.icon} ${area.name}` : ""}
                    </span>
                  </span>
                  <button
                    className="done-undo"
                    onClick={() => {
                      actions.toggleTask(t.id);
                      toast.show("חזרה לרשימה", "↩️");
                    }}
                  >
                    ↩️ החזרה
                  </button>
                  <ConfirmButton
                    label="🗑️"
                    confirmLabel="למחוק?"
                    className="done-del"
                    onConfirm={() => actions.deleteTask(t.id)}
                  />
                </div>
              );
            })}
          </div>
        ))
      )}
    </Sheet>
  );
}

// ---- מעקב ------------------------------------------------------------------------
export function DoneTrackSheet({ onClose }: { onClose: () => void }) {
  const data = useData();
  const toast = useToast();
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const done = data.trackItems.filter(
    (t) => t.done && (!needle || t.title.toLowerCase().includes(needle)),
  );
  const groups = byDay<TrackItem>(done, (t) => t.completedAt);

  return (
    <Sheet title="📌 מה שטופל" onClose={onClose} autoFocus={false}>
      {done.length > 6 || q ? <Search value={q} onChange={setQ} /> : null}
      {done.length === 0 ? (
        <Empty emoji="📌" title="עוד לא טופל כלום" text="מה שמסמנים ✓ במעקב מגיע לכאן." />
      ) : (
        groups.map((g) => (
          <div className="done-day" key={g.day}>
            <div className="done-day-head">
              <span>{g.day ? relativeDay(g.day) : "בלי תאריך"}</span>
              <span className="tiny faint">{g.items.length}</span>
            </div>
            {g.items.map((t) => {
              const area = data.areas.find((a) => a.id === t.areaId);
              return (
              <div
                className={`done-row ${area ? "topic" : ""}`}
                key={t.id}
                style={{ ["--area" as string]: area?.color ?? "var(--area-none)" }}
              >
                <span className="done-tick">✓</span>
                <span className="grow" style={{ minWidth: 0 }}>
                  <span className="done-title">{t.title}</span>
                  {area && (
                    <span className="tiny faint" style={{ display: "block" }}>
                      {area.icon} {area.name}
                    </span>
                  )}
                </span>
                <button
                  className="done-undo"
                  onClick={() => {
                    actions.toggleTrackItem(t.id);
                    toast.show("חזר למעקב", "📌");
                  }}
                >
                  ↩️ החזרה
                </button>
                <ConfirmButton
                  label="🗑️"
                  confirmLabel="למחוק?"
                  className="done-del"
                  onConfirm={() => actions.deleteTrackItem(t.id)}
                />
              </div>
              );
            })}
          </div>
        ))
      )}
    </Sheet>
  );
}

// ---- מטרות ------------------------------------------------------------------------
export function DoneGoalsSheet({
  horizon,
  onClose,
}: {
  horizon: GoalHorizon;
  onClose: () => void;
}) {
  const data = useData();
  const toast = useToast();
  const done = data.goals.filter((g) => g.horizon === horizon && g.status === "done");
  const sorted = [...done].sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));
  const isShort = horizon === "short";

  return (
    <Sheet title={isShort ? "🏆 מטרות שהושגו" : "🏆 שאיפות שהגעתם אליהן"} onClose={onClose} autoFocus={false}>
      {sorted.length === 0 ? (
        <Empty
          emoji="🏆"
          title="עוד אין כאן"
          text="כשמסמנים מטרה כ״הושגה״ היא עוברת לכאן — מקום לראות כמה כבר עשיתם."
        />
      ) : (
        sorted.map((g: Goal) => {
          const area = data.areas.find((a) => a.id === g.areaId);
          return (
            <div className="done-row goal" key={g.id}>
              <span className="done-trophy">🏆</span>
              <button
                className="grow done-open"
                onClick={() => {
                  onClose();
                  navigate(`/aspiration/${g.id}`);
                }}
              >
                <span className="done-title">{g.title}</span>
                <span className="tiny faint" style={{ display: "block" }}>
                  {g.completedAt ? `הושג ${relativeDay(toISO(new Date(g.completedAt)))}` : "הושג"}
                  {area ? ` · ${area.icon} ${area.name}` : ""}
                </span>
              </button>
              <button
                className="done-undo"
                onClick={() => {
                  actions.updateGoal(g.id, { status: "active", completedAt: undefined });
                  toast.show("חזרה לקיר", "↩️");
                }}
              >
                ↩️ החזרה
              </button>
            </div>
          );
        })
      )}
    </Sheet>
  );
}
