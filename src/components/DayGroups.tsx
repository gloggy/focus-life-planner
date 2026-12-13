import type { Area, Task } from "../lib/types";
import { addDaysISO, dayName, toISO, todayISO, weekDays } from "../lib/util";
import { TaskRow } from "./rows";

/**
 * A week of missions, split day by day.
 *
 * A flat "this week" list hides which day anything is actually on, which is the
 * only reason to look at a week in the first place. Empty days are dropped —
 * except today, the one day that has to be visible even when it is clear.
 *
 * Shared by the משימות tab and by לו״ז, so the two never drift apart.
 */
export function DayGroupedTasks({
  tasks,
  anchor,
  weekStart,
  areas,
  onOpen,
  emptyText = "אין משימות להיום — שקט, או הזדמנות להתקדם במשהו גדול.",
}: {
  /** Dated tasks to place; anything outside the anchor's week is ignored. */
  tasks: Task[];
  anchor: Date;
  weekStart: number;
  areas: Area[];
  onOpen: (t: Task) => void;
  emptyText?: string;
}) {
  const today = todayISO();
  const groups = weekDays(anchor, weekStart)
    .map((d) => {
      const iso = toISO(d);
      return { iso, date: d, tasks: tasks.filter((t) => t.dueDate === iso) };
    })
    .filter((g) => g.tasks.length > 0 || g.iso === today);

  if (!groups.length) return null;

  // Always "<which day> · <date>" — "היום · יום רביעי" says the same thing twice.
  const label = (iso: string, d: Date) => {
    const name =
      iso === today ? "היום" : iso === addDaysISO(today, 1) ? "מחר" : dayName(d);
    return `${name} · ${d.getDate()}.${d.getMonth() + 1}`;
  };

  return (
    <>
      {groups.map((g) => (
        <div className={`day-group ${g.iso === today ? "today" : ""}`} key={g.iso}>
          <div className="day-head">
            <span className="day-name">{label(g.iso, g.date)}</span>
            {g.tasks.length > 0 && <span className="day-count">{g.tasks.length}</span>}
          </div>
          {g.tasks.length ? (
            <div className="stack" style={{ gap: 8 }}>
              {g.tasks.map((t) => (
                <TaskRow
                  key={t.id}
                  task={t}
                  area={areas.find((a) => a.id === t.areaId)}
                  onOpen={onOpen}
                />
              ))}
            </div>
          ) : (
            <p className="tiny faint center" style={{ margin: "2px 0 0" }}>
              {emptyText}
            </p>
          )}
        </div>
      ))}
    </>
  );
}
