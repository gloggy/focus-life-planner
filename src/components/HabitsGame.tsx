import { useState } from "react";
import "./habits-game.css";
import { getState, actions, useData, useSettings } from "../lib/store";
import type { AppData, Habit } from "../lib/types";
import {
  activeHabits,
  habitDayXp,
  habitDone,
  habitDueOn,
  habitStreak,
  habitTickMessage,
  habitValue,
  habitWeekStats,
  levelInfo,
  totalXp,
} from "../lib/selectors";
import { addDays, addDaysISO, startOfWeek, toISO, todayISO } from "../lib/util";
import { Sheet } from "./Sheet";
import { useToast } from "./ui";

/**
 * הרגלים, the game version (option ו׳ from the design canvas): your level and
 * streak on top, today's habits as bubbles that fill
 * up, the bonus actions — each worth its own points — and the week habit by habit.
 */

const DOW = ["א", "ב", "ג", "ד", "ה", "ו", "ש"];

/** Consecutive days, ending today (or yesterday while today is still open), with any habit done. */
function activeStreak(data: AppData): number {
  const habits = activeHabits(data).filter((h) => h.tier !== "special");
  const any = (iso: string) => habits.some((h) => (data.habitLogs[h.id]?.[iso] || 0) > 0);
  let cursor = todayISO();
  if (!any(cursor)) cursor = addDaysISO(cursor, -1);
  let n = 0;
  while (any(cursor) && n < 3650) {
    n++;
    cursor = addDaysISO(cursor, -1);
  }
  return n;
}

function useCelebrate() {
  const toast = useToast();
  return (before: AppData, h: Habit) => {
    const hit = habitTickMessage(before, getState().data, h);
    if (hit) toast.show(hit.msg, hit.emoji);
  };
}

/** רמה · points to the next level · the streak. */
export function LevelCard() {
  const data = useData();
  const info = levelInfo(totalXp(data));
  const streak = activeStreak(data);
  return (
    <div className="hg-level">
      <span className="hg-level-badge">
        <small>רמה</small>
        <b>{info.level}</b>
      </span>
      <span className="hg-level-main">
        <span className="hg-level-top">
          <span>
            {info.into} / {info.need} נקודות
          </span>
          <span className="hg-level-left">עוד {info.need - info.into}</span>
        </span>
        <span className="hg-bar">
          <span style={{ width: `${Math.round(info.progress * 100)}%` }} />
        </span>
      </span>
      <span className="hg-streak" title="ימים ברצף">
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-5 3-6 0 2 1 3 2 3 0-3 0-5 1-8z"
            fill="currentColor"
          />
        </svg>
        <b>{streak}</b>
        <small>ימים</small>
      </span>
    </div>
  );
}

/**
 * The week, habit by habit: seven day pills in the habit's own colour. A done
 * day is filled, a counted habit fills partway, a day it is not scheduled on
 * is dashed. Tapping a day marks it — that is how a past day gets recorded.
 *
 * Which habits: the ones you picked (Habit.weekly); a habit you never picked
 * or dropped follows the automatic rule — `auto` — like before.
 */
export function HabitWeek({
  pool,
  auto,
  onToggle,
  onEdit,
}: {
  pool: Habit[];
  auto: (h: Habit) => boolean;
  onToggle: (h: Habit, iso: string, on: boolean) => void;
  onEdit: (h: Habit) => void;
}) {
  const data = useData();
  const settings = useSettings();
  const [picking, setPicking] = useState(false);
  const shown = (h: Habit) => h.weekly ?? auto(h);
  const habits = pool.filter(shown);
  const today = todayISO();
  const start = startOfWeek(new Date(), settings.weekStart);
  const week = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const now = habitWeekStats(data, settings.weekStart, { habits });
  const last = habitWeekStats(data, settings.weekStart, { offset: -1, habits });
  const delta = Math.round((now.pct - last.pct) * 100);
  const custom = pool.some((h) => h.weekly !== undefined);

  return (
    <div className="hw">
      <div className="hg-week-head">
        <b>השבוע</b>
        <button className="hw-pick" onClick={() => setPicking(true)}>
          {custom ? `${habits.length} הרגלים · שינוי` : "בחירת הרגלים"}
        </button>
      </div>
      {habits.length > 0 && (
        <div className="hw-stats">
          {now.done} מתוך {now.due} עד היום · <em>{Math.round(now.pct * 100)}%</em>
          {last.due > 0 && delta !== 0 && (
            <> · {delta > 0 ? `+${delta}%` : `${delta}%`} מהשבוע שעבר</>
          )}
        </div>
      )}

      {habits.map((h) => {
        const target = h.target ?? 1;
        const days = week.map((d) => {
          const iso = toISO(d);
          const value = data.habitLogs[h.id]?.[iso] || 0;
          return {
            d,
            iso,
            due: habitDueOn(h, d),
            done: habitDone(data, h, iso),
            part: Math.min(1, value / target),
            future: iso > today,
          };
        });
        const due = days.filter((x) => x.due).length;
        const done = days.filter((x) => x.due && x.done).length;
        const streak = habitStreak(data, h);
        return (
          <div key={h.id} className="hw-row" style={{ ["--hc" as string]: h.color }}>
            <button className="hw-head" onClick={() => onEdit(h)}>
              <span className="hw-icon">{h.icon}</span>
              <span className="hw-title">{h.title}</span>
              {streak > 1 && (
                <span className="hw-streak" title="ימים ברצף">
                  🔥{streak}
                </span>
              )}
              <span className={`hw-count ${due && done >= due ? "full" : ""}`}>
                <b>{done}</b>/{due}
              </span>
            </button>
            <div className="hw-days">
              {days.map((x) => (
                <button
                  key={x.iso}
                  className={`hw-day ${x.due ? "" : "off"} ${x.done ? "done" : ""} ${x.iso === today ? "today" : ""}`}
                  disabled={x.future}
                  onClick={() => onToggle(h, x.iso, x.done)}
                  aria-pressed={x.done}
                  aria-label={`${h.title} — ${x.iso}`}
                >
                  {!x.done && x.part > 0 && (
                    <span className="hw-day-fill" style={{ height: `${Math.round(x.part * 100)}%` }} />
                  )}
                  <span className="hw-day-letter">{DOW[x.d.getDay()]}</span>
                </button>
              ))}
            </div>
          </div>
        );
      })}

      {!habits.length && (
        <button className="link-btn" onClick={() => setPicking(true)}>
          + לבחור הרגלים למעקב השבועי
        </button>
      )}

      {picking && (
        <Sheet title="מעקב שבועי" onClose={() => setPicking(false)}>
          <p className="tiny faint" style={{ margin: "0 2px 10px" }}>
            מה שתסמן כאן יופיע בהתקדמות השבועית. בלי בחירה — מופיעים ההרגלים
            שסימנת בשבועיים האחרונים.
          </p>
          <div className="stack" style={{ gap: 8 }}>
            {pool.map((h) => {
              const on = shown(h);
              return (
                <button
                  key={h.id}
                  className={`hw-pick-row ${on ? "on" : ""}`}
                  style={{ ["--hc" as string]: h.color }}
                  onClick={() => actions.updateHabit(h.id, { weekly: !on })}
                  aria-pressed={on}
                >
                  <span className="hw-icon">{h.icon}</span>
                  <span className="hw-title">{h.title}</span>
                  {h.weekly === undefined && <span className="tiny faint">אוטומטי</span>}
                  <span className="hw-pick-box" aria-hidden="true">
                    {on && (
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="m5 13 4 4L19 7" />
                      </svg>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
          {custom && (
            <button
              className="link-btn"
              style={{ marginTop: 12 }}
              onClick={() =>
                pool.forEach((h) => h.weekly !== undefined && actions.updateHabit(h.id, { weekly: undefined }))
              }
            >
              חזרה לבחירה האוטומטית
            </button>
          )}
        </Sheet>
      )}
    </div>
  );
}

const RING = 2 * Math.PI * 28;

/**
 * Today's habits as bubbles. Tap: a simple habit toggles, a counted one goes
 * up a step (the last glass fills the ring). Long-press takes a counted one
 * back down a step, for the glass that was not really drunk.
 */
export function HabitBubbles({ onEdit }: { onEdit: (h: Habit) => void }) {
  const data = useData();
  const celebrate = useCelebrate();
  const today = todayISO();
  const now = new Date();
  const basics = activeHabits(data).filter((h) => h.tier === "basic");
  if (!basics.length) return null;

  // The count is today's work: a day off only counts if you did it anyway.
  const counted = basics.filter((h) => habitDueOn(h, now) || habitDone(data, h, today));
  const doneCount = counted.filter((h) => habitDone(data, h, today)).length;
  const xpToday = activeHabits(data).reduce(
    (s, h) => s + habitDayXp(h, data.habitLogs[h.id]?.[today] || 0),
    0,
  );

  const tap = (h: Habit) => {
    const before = getState().data;
    const value = before.habitLogs[h.id]?.[today] || 0;
    const target = h.target ?? 1;
    if (target > 1) {
      if (value >= target) return;
      actions.logHabit(h.id, today, 1);
    } else {
      actions.setHabitDone(h.id, today, value < 1);
    }
    celebrate(before, h);
  };

  const back = (h: Habit) => {
    const value = getState().data.habitLogs[h.id]?.[today] || 0;
    if ((h.target ?? 1) > 1 && value > 0) actions.setHabitCount(h.id, today, value - 1);
  };

  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="hg-sec">
        <b>ההרגלים של היום</b>
        <span>
          {doneCount}/{counted.length} · +{xpToday} היום
        </span>
      </div>
      <div className="hg-bubbles">
        {basics.map((h) => {
          const value = data.habitLogs[h.id]?.[today] || 0;
          const target = h.target ?? 1;
          const p = Math.min(1, value / target);
          const done = p >= 1;
          return (
            <button
              key={h.id}
              className={`hg-bubble ${done ? "done" : ""} ${habitDueOn(h, now) ? "" : "off"}`}
              style={{ ["--hc" as string]: h.color }}
              onClick={() => tap(h)}
              onContextMenu={(e) => {
                e.preventDefault();
                if (target > 1 && value > 0) back(h);
                else onEdit(h);
              }}
              aria-pressed={done}
              aria-label={`${h.title}${target > 1 ? ` ${value} מתוך ${target}` : ""}`}
            >
              <span className="hg-ring">
                <svg width="60" height="60" viewBox="0 0 64 64" aria-hidden="true">
                  <circle className="hg-ring-bg" cx="32" cy="32" r="28" />
                  {p > 0 && <circle
                    className="hg-ring-fill"
                    cx="32"
                    cy="32"
                    r="28"
                    strokeDasharray={`${(RING * p).toFixed(1)} ${RING.toFixed(1)}`}
                    transform="rotate(-90 32 32)"
                  />}
                </svg>
                <span className="hg-ring-icon">{h.icon}</span>
                {done && (
                  <span className="hg-ring-check" aria-hidden="true">
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m5 13 4 4L19 7" />
                    </svg>
                  </span>
                )}
              </span>
              <span className="hg-bubble-name">
                {h.title}
                {target > 1 && ` ${value}/${target}`}
              </span>
            </button>
          );
        })}
      </div>
      <p className="tiny faint center" style={{ margin: 0 }}>
        הקשה מסמנת · לחיצה ארוכה על הרגל עם מונה מורידה אחד
      </p>
    </div>
  );
}

const BONUS_OPEN_KEY = "maslul.ui.bonusOpen";

function readBonusOpen(): boolean {
  try {
    return localStorage.getItem(BONUS_OPEN_KEY) !== "0";
  } catch {
    return true;
  }
}

/**
 * רשימת הפעולות — one-offs, each worth the points you gave it. The head folds
 * the list away (remembered on this device); closed, it still tells you how
 * many you did today and what they were worth.
 */
export function BonusActions({ onEdit }: { onEdit: (h: Habit) => void }) {
  const data = useData();
  const celebrate = useCelebrate();
  const [open, setOpen] = useState(readBonusOpen);
  const today = todayISO();
  const list = activeHabits(data).filter((h) => h.tier === "special");
  if (!list.length) return null;

  const doneToday = list.filter((h) => habitDone(data, h, today));
  const earned = doneToday.reduce((sum, h) => sum + habitValue(h), 0);
  const toggle = () => {
    const next = !open;
    setOpen(next);
    try {
      localStorage.setItem(BONUS_OPEN_KEY, next ? "1" : "0");
    } catch {
      /* private mode — it just will not be remembered */
    }
  };

  return (
    <div className={`hg-bonus-wrap ${open ? "open" : ""}`}>
      <button className="hg-bonus-head" onClick={toggle} aria-expanded={open}>
        <b>פעולות בונוס</b>
        <span className="hg-bonus-sum">
          {doneToday.length}/{list.length}
          {earned > 0 && <em> · +{earned}</em>}
        </span>
        <span className="hg-bonus-chev" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="m5 9 7 7 7-7" />
          </svg>
        </span>
      </button>
      <div className="hg-fold" aria-hidden={!open}>
        <div className="hg-fold-inner">
      <div className="hg-bonus">
        {list.map((h) => {
          const done = habitDone(data, h, today);
          return (
            <div key={h.id} className={`hg-bonus-row ${done ? "done" : ""}`}>
              <button
                className="hg-bonus-main"
                onClick={() => {
                  const before = getState().data;
                  actions.setHabitDone(h.id, today, !done);
                  celebrate(before, h);
                }}
                aria-pressed={done}
              >
                <span className="hg-bonus-icon">{h.icon}</span>
                <span className="hg-bonus-title">{h.title}</span>
                <span className="hg-bonus-xp">{done ? "✓ " : "+"}{habitValue(h)}</span>
              </button>
              <button className="link-btn tiny" onClick={() => onEdit(h)} aria-label={`עריכת ${h.title}`}>
                ✏️
              </button>
            </div>
          );
        })}
      </div>
        </div>
      </div>
    </div>
  );
}
