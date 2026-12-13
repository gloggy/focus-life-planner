import { useMemo } from "react";
import { useData, useSettings } from "../lib/store";
import { useSticky } from "../lib/sticky";
import type { Habit } from "../lib/types";
import {
  activeHabits,
  habitBestStreak,
  habitCompletions,
  habitDayRate,
  habitDone,
  habitDueOn,
  habitRate,
  habitStreak,
  habitWeekStats,
  levelInfo,
  levelTitle,
  perfectDays,
  totalXp,
} from "../lib/selectors";
import { addDaysISO, fromISO, startOfWeek, toISO, todayISO } from "../lib/util";
import { Collapsible, Ring, Stat } from "./ui";
import { Bars } from "./charts";

const WEEKS = 12;
const DOW = ["א", "ב", "ג", "ד", "ה", "ו", "ש"];

/**
 * The two small rings at the top of הרגלים: today's basic habits, and the whole
 * week's. Basic only on purpose — those are the ones meant to happen every
 * day; the demanding ones would make an ordinary day look like a failure.
 */
export function BasicRings() {
  const data = useData();
  const settings = useSettings();
  const today = todayISO();

  const basics = activeHabits(data).filter((h) => h.tier === "basic");
  if (!basics.length) return null;

  const t = habitWeekStats(data, settings.weekStart, { tier: "basic", wholeWeek: true });
  const now = fromISO(today);
  const dueToday = basics.filter((h) => habitDueOn(h, now));
  const doneToday = dueToday.filter((h) => habitDone(data, h, today)).length;

  return (
    <div className="basic-rings">
      <div className="basic-ring">
        <Ring progress={dueToday.length ? doneToday / dueToday.length : 0} size={50} stroke={6}>
          <span className="basic-ring-num">
            {doneToday}/{dueToday.length}
          </span>
        </Ring>
        <span className="basic-ring-text">
          <b>היום</b>
          <span className="tiny faint">
            {dueToday.length === 0
              ? "אין הרגלים בסיסיים היום"
              : doneToday === dueToday.length
                ? "כל הבסיסיים ✓"
                : `עוד ${dueToday.length - doneToday} בסיסיים`}
          </span>
        </span>
      </div>
      <div className="basic-ring">
        <Ring progress={t.pct} size={50} stroke={6}>
          <span className="basic-ring-num">{Math.round(t.pct * 100)}%</span>
        </Ring>
        <span className="basic-ring-text">
          <b>השבוע</b>
          <span className="tiny faint">
            {t.done} מתוך {t.due} בסיסיים
          </span>
        </span>
      </div>
    </div>
  );
}

/**
 * היסטוריית ההרגלים — under the week grid, the longer view: twelve weeks of
 * days as a heat map, week-by-week consistency, and how each habit is really
 * doing over the last month rather than the last few days.
 */
export function HabitHistory() {
  const data = useData();
  const settings = useSettings();
  const today = todayISO();

  const [open, setOpen] = useSticky("habits.history", false);

  const h = useMemo(() => {
    // ---- 12 weeks of days, columns = weeks, rows = weekdays ----
    const first = startOfWeek(fromISO(addDaysISO(today, -(WEEKS - 1) * 7)), settings.weekStart);
    const firstISO = toISO(first);
    const columns = Array.from({ length: WEEKS }, (_, w) =>
      Array.from({ length: 7 }, (_, d) => {
        const iso = addDaysISO(firstISO, w * 7 + d);
        return { iso, rate: iso > today ? undefined : habitDayRate(data, iso) };
      }),
    );

    // ---- 8 weeks of consistency ----
    const weeks = Array.from({ length: 8 }, (_, i) => {
      const offset = i - 7;
      const w = habitWeekStats(data, settings.weekStart, { offset });
      return {
        label: offset === 0 ? "השבוע" : `${-offset}`,
        value: Math.round(w.pct * 100),
        hint: `${w.done}/${w.due}`,
      };
    });

    const habits = activeHabits(data).filter((x) => x.tier !== "special");
    const rows = habits
      .map((habit) => ({
        habit,
        streak: habitStreak(data, habit),
        best: habitBestStreak(data, habit),
        rate: habitRate(data, habit, 30),
      }))
      .sort((a, b) => b.rate - a.rate);

    const xp = totalXp(data);
    return {
      columns,
      weeks,
      rows,
      level: levelInfo(xp),
      perfect: perfectDays(data),
      completions: habits.reduce((n, x) => n + habitCompletions(data, x), 0),
    };
  }, [data, settings.weekStart, today]);

  if (!h.rows.length) return null;

  // Behind a bar: the week above is what you act on; this is for looking back.
  return (
    <Collapsible label="📈 היסטוריית ההרגלים" open={open} onToggle={setOpen}>

      {/* A GitHub-style heat map: the darker the day, the more of it got done. */}
      <div className="card tight">
        <div className="heat-wrap">
          <div className="heat-dows">
            {Array.from({ length: 7 }, (_, i) => (
              <span key={i}>{DOW[(settings.weekStart + i) % 7]}</span>
            ))}
          </div>
          <div className="heat">
            {h.columns.map((col, w) => (
              <div className="heat-col" key={w}>
                {col.map((c) => (
                  <i
                    key={c.iso}
                    className={`heat-cell ${c.iso === today ? "today" : ""}`}
                    title={
                      c.rate == null ? c.iso : `${c.iso} · ${Math.round(c.rate * 100)}%`
                    }
                    style={
                      c.rate == null
                        ? undefined
                        : { ["--rate" as string]: String(0.15 + c.rate * 0.85) }
                    }
                    data-empty={c.rate == null ? "" : undefined}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
        <div className="heat-legend">
          <span className="tiny faint">פחות</span>
          {[0, 0.33, 0.66, 1].map((r) => (
            <i
              key={r}
              className="heat-cell"
              style={{ ["--rate" as string]: String(0.15 + r * 0.85) }}
            />
          ))}
          <span className="tiny faint">יותר</span>
          <span className="tiny faint" style={{ marginInlineStart: "auto" }}>
            12 השבועות האחרונים
          </span>
        </div>
      </div>

      {h.weeks.some((w) => w.value > 0) && (
        <div className="card">
          <div className="tiny faint" style={{ fontWeight: 800, marginBottom: 8 }}>
            עקביות, שבוע אחרי שבוע
          </div>
          <Bars data={h.weeks} color="var(--warn)" />
          <p className="tiny faint center" style={{ marginTop: 8 }}>
            אחוז ההרגלים שסומנו מתוך אלה שהיו אמורים להיות. המספרים — כמה שבועות אחורה.
          </p>
        </div>
      )}

      {/* Each habit over the last month: streak now, best ever, and the rate. */}
      <div className="card stack" style={{ gap: 9 }}>
        <div className="row between">
          <span className="tiny faint" style={{ fontWeight: 800 }}>
            כל הרגל, ב־30 הימים האחרונים
          </span>
          <span className="tiny faint">🔥 רצף · 🏆 שיא</span>
        </div>
        {h.rows.map((r) => (
          <HistoryRow key={r.habit.id} {...r} />
        ))}
      </div>

      <div className="grid-3">
        <Stat value={h.completions} label="סימונים בסך הכול" />
        <Stat value={h.perfect} label="ימים מושלמים" />
        <Stat value={`רמה ${h.level.level}`} label={levelTitle(h.level.level)} />
      </div>
    </Collapsible>
  );
}

function HistoryRow({
  habit,
  streak,
  best,
  rate,
}: {
  habit: Habit;
  streak: number;
  best: number;
  rate: number;
}) {
  return (
    <div className="hist-row" style={{ ["--area" as string]: habit.color }}>
      <span className="hist-ico">{habit.icon}</span>
      <span className="hist-main">
        <span className="hist-name">{habit.title}</span>
        <span className="hist-bar">
          <span style={{ width: `${Math.round(rate * 100)}%` }} />
        </span>
      </span>
      <span className="hist-nums tabular">
        <b>{Math.round(rate * 100)}%</b>
        <span className="tiny faint">
          🔥{streak} · 🏆{best}
        </span>
      </span>
    </div>
  );
}
