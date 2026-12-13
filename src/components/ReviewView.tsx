import { useData, useSettings } from "../lib/store";
import { navigate } from "../lib/router";
import type { Task } from "../lib/types";
import {
  activeHabits,
  habitDone,
  habitDueOn,
  journalStreak,
  sortTasks,
} from "../lib/selectors";
import {
  addDays,
  areaVars,
  formatDayMonth,
  fromISO,
  gradAttr,
  startOfWeek,
  toISO,
  todayISO,
  weekDays,
} from "../lib/util";
import { Empty, SectionTitle, Stat } from "./ui";
import { TaskRow } from "./rows";
import { JOURNAL_KINDS } from "./JournalView";

const kindMeta = (k: string) =>
  JOURNAL_KINDS.find((x) => x.value === k) || JOURNAL_KINDS[JOURNAL_KINDS.length - 1];

/** How the week went, from the data the app already has. */
export function useWeekReview(offset = 0) {
  const data = useData();
  const settings = useSettings();
  const today = todayISO();

  const start = addDays(startOfWeek(new Date(), settings.weekStart), offset * 7);
  const days = weekDays(start, settings.weekStart);
  const from = toISO(days[0]);
  const to = toISO(days[6]);
  const inWeek = (iso?: string) => !!iso && iso >= from && iso <= to;

  const finished = data.tasks
    .filter((t) => t.done && t.completedAt && inWeek(toISO(new Date(t.completedAt))))
    .sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));

  // Slipped: due inside the week, still open, and the day has passed.
  const slipped = data.tasks
    .filter((t) => !t.done && inWeek(t.dueDate) && (t.dueDate as string) < today)
    .sort(sortTasks);

  const habits = activeHabits(data);
  let due = 0;
  let ticked = 0;
  const perHabit = habits.map((h) => {
    let d = 0;
    let x = 0;
    for (const day of days) {
      const iso = toISO(day);
      if (iso > today) continue; // the rest of the week has not happened yet
      if (!habitDueOn(h, day)) continue;
      d++;
      if (habitDone(data, h, iso)) x++;
    }
    due += d;
    ticked += x;
    return { habit: h, due: d, done: x };
  });

  const moments = data.journal
    .filter((e) => inWeek(e.date))
    .sort((a, b) => b.date.localeCompare(a.date));

  const events = data.meetings.filter((m) => inWeek(m.date));

  return {
    from,
    to,
    label: `${formatDayMonth(days[0])} – ${formatDayMonth(days[6])}`,
    isThisWeek: offset === 0,
    finished,
    slipped,
    perHabit: perHabit.filter((p) => p.due > 0),
    consistency: due ? ticked / due : 0,
    ticked,
    due,
    moments,
    events,
    streak: journalStreak(data),
  };
}

/**
 * סיכום שבועי — the app collects all of this anyway; this is the screen that
 * hands it back to you. Not a dashboard for its own sake: what you finished,
 * what slipped (so it can be dealt with), whether the habits held, and the
 * moments worth remembering.
 */
export function ReviewView() {
  const data = useData();
  const r = useWeekReview(0);

  const rows = (list: Task[]) => (
    <div className="stack" style={{ gap: 8 }}>
      {list.slice(0, 12).map((t) => (
        <TaskRow
          key={t.id}
          task={t}
          area={data.areas.find((a) => a.id === t.areaId)}
          onOpen={() => navigate("/missions/all")}
          showDate
        />
      ))}
    </div>
  );

  const empty =
    r.finished.length === 0 &&
    r.slipped.length === 0 &&
    r.moments.length === 0 &&
    r.due === 0;

  return (
    <div className="stack">
      <div className="card">
        <div className="row between">
          <div>
            <div style={{ fontWeight: 800, fontSize: 17 }}>השבוע שהיה</div>
            <div className="small muted">{r.label}</div>
          </div>
          <span className="tag" style={{ fontSize: 13 }}>
            {Math.round(r.consistency * 100)}% עקביות
          </span>
        </div>
      </div>

      <div className="grid-3">
        <Stat value={r.finished.length} label="משימות שסיימת" />
        <Stat value={r.slipped.length} label="שנשארו פתוחות" />
        <Stat value={r.moments.length} label="רגעים ביומן" />
      </div>

      {empty ? (
        <Empty
          emoji="🪞"
          title="השבוע עוד ריק"
          text="סמן משימות, תייק רגע ביומן, סמן הרגלים — וכאן תראה איך השבוע נראה באמת."
        />
      ) : (
        <>
          {r.finished.length > 0 && (
            <>
              <SectionTitle title="✅ מה סיימת" count={r.finished.length} />
              {rows(r.finished)}
            </>
          )}

          {r.slipped.length > 0 && (
            <>
              <SectionTitle title="⏳ מה נשאר פתוח" count={r.slipped.length} />
              <p className="tiny faint" style={{ marginInlineStart: 4 }}>
                עבר להן התאריך ועדיין לא סומנו. אפשר לדחות, למחוק, או פשוט לעשות.
              </p>
              {rows(r.slipped)}
            </>
          )}

          {r.perHabit.length > 0 && (
            <>
              <SectionTitle
                title="🔥 הרגלים"
                count={`${r.ticked}/${r.due}`}
              />
              <div className="card stack" style={{ gap: 10 }}>
                {r.perHabit.map(({ habit, due, done }) => (
                  <div key={habit.id}>
                    <div className="row between" style={{ marginBottom: 4 }}>
                      <span className="small" style={{ fontWeight: 600 }}>
                        {habit.icon} {habit.title}
                      </span>
                      <span className="tiny faint tabular">
                        {done}/{due}
                      </span>
                    </div>
                    <div className="bar" style={{ ["--area" as string]: habit.color }}>
                      <span style={{ width: `${due ? (done / due) * 100 : 0}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {r.moments.length > 0 && (
            <>
              <SectionTitle title="📔 רגעים מהשבוע" count={r.moments.length} />
              <div className="stack" style={{ gap: 8 }}>
                {r.moments.map((e) => {
                  const meta = kindMeta(e.kind);
                  const area = data.areas.find((a) => a.id === e.areaId);
                  return (
                    <button
                      key={e.id}
                      className="row-item tinted"
                      style={{ ["--area" as string]: meta.color }}
                      onClick={() => navigate("/thoughts?tab=journal")}
                    >
                      <span className="stream-badge">{meta.emoji}</span>
                      <span className="grow" style={{ minWidth: 0 }}>
                        <span className="row-title">{e.title}</span>
                        <span className="row-meta">
                          <span>{formatDayMonth(fromISO(e.date))}</span>
                          {area && (
                            <span className="area-tag" data-grad={gradAttr(area)} style={areaVars(area)}>
                              <span className="area-tag-ico">{area.icon}</span>
                              {area.name}
                            </span>
                          )}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {r.events.length > 0 && (
            <p className="tiny faint center">
              היו לך {r.events.length} אירועים בלו״ז השבוע.
            </p>
          )}
        </>
      )}
    </div>
  );
}
