import { useEffect, useState, useSyncExternalStore } from "react";
import { useData, useSettings } from "../lib/store";
import { useRoute } from "../lib/router";
import { useSticky } from "../lib/sticky";
import type { AppData, Birthday, ClassSlot, Meeting, Settings, Task } from "../lib/types";
import {
  birthdaysOn,
  classesForDate,
  hebrewBirthdaysOn,
  meetingsForDate,
  tasksForDate,
} from "../lib/selectors";
import { HOLIDAY_COLOR, hebrewDateLabel, holidaysOn, type Holiday } from "../lib/hebcal";
import {
  HE_MONTHS,
  addDays,
  addDaysISO,
  addMonths,
  dayName,
  formatDayMonth,
  fromISO,
  startOfWeek,
  toISO,
  todayISO,
} from "../lib/util";
import { Empty, Segmented, useToast } from "./ui";
import { MeetingRow, TaskRow } from "./rows";
import { TaskEditor } from "./TaskEditor";
import { MeetingEditor } from "./MeetingEditor";
import { ClassEditor, ClassRow } from "./Timetable";
import { BirthdayEditor } from "./Birthdays";
import { AllDayStrip } from "./AllDay";
import { AcademicMonth, AcademicRow, KIND_META } from "./Academic";
import {
  academicOn,
  academicSnapshot,
  digestState,
  loadAcademic,
  onAcademicChange,
  type AcademicItem,
} from "../lib/digest";
import { gcalState, googleOn, onGcalChange, refreshGoogleIfStale, calendarOf, type GoogleEvent } from "../lib/gcal";
import { GoogleEventSheet, GoogleRow } from "./GoogleCal";
import { IconChevronLeft, IconChevronRight, IconPlus } from "./icons";

/**
 * The calendar's zoom levels. A single day
 * is not one of them: tapping a day in the strip opens it inside the week,
 * which is where it belongs.
 */
type Scope = "week" | "month";

const SCOPES: Array<{ value: Scope; label: string }> = [
  { value: "week", label: "שבוע" },
  { value: "month", label: "חודש" },
];

interface DayGroup {
  iso: string;
  date: Date;
  meetings: Meeting[];
  tasks: Task[];
  /** From מערכת השעות — the same classes every week, on their weekday. */
  classes: ClassSlot[];
  /** All-day markers: the Jewish calendar, and the people you know. */
  holidays: Holiday[];
  birthdays: Birthday[];
  /** 🎓 What the university expects on this day (homework, projects, exams). */
  academic: AcademicItem[];
  /** 📅 From the connected Google calendars — read-only here. */
  google: GoogleEvent[];
}

/** "היום · שישי 16.10", "שלישי 20.10" — the day, nothing else. */
function dayLabel(iso: string, d: Date, today: string): string {
  const weekday = dayName(d).replace(/^יום\s+/, "");
  const date = `${weekday} ${d.getDate()}.${d.getMonth() + 1}`;
  if (iso === today) return `היום · ${date}`;
  if (iso === addDaysISO(today, 1)) return `מחר · ${date}`;
  if (iso === addDaysISO(today, -1)) return `אתמול · ${date}`;
  return date;
}

function groupFor(data: AppData, settings: Settings, d: Date): DayGroup {
  const iso = toISO(d);
  return {
    iso,
    date: d,
    meetings: meetingsForDate(data, iso),
    tasks: tasksForDate(data, iso).filter((t) => !t.done),
    classes: settings.hideClasses ? [] : classesForDate(data, settings, iso),
    holidays: settings.showHolidays === false ? [] : holidaysOn(iso),
    birthdays: [...birthdaysOn(data, iso), ...hebrewBirthdaysOn(data, iso)],
    academic: academicOn(iso),
    google: googleOn(iso),
  };
}

export function ScheduleView() {
  const data = useData();
  const settings = useSettings();
  const toast = useToast();
  const route = useRoute();

  const paramDay = route.params.get("d");

  // Sticky: leaving לו״ז and coming back should show the week (or month) you
  // were on, not reset to today. A ?d= link still overrides it.
  const [scope, setScope] = useSticky<Scope>("schedule.scope", "week");
  /** חודש: everything, or only what the university expects (homework, projects, exams). */
  const [monthMode, setMonthMode] = useSticky<"all" | "academic">("schedule.monthMode", "all");
  const hasAcademic = !!digestState().key;
  // Re-render when the academic list arrives; ask for it once per visit.
  useSyncExternalStore(onAcademicChange, academicSnapshot, academicSnapshot);
  useEffect(() => {
    if (hasAcademic) loadAcademic().catch(() => undefined);
  }, [hasAcademic]);
  useSyncExternalStore(onGcalChange, gcalState, gcalState);
  useEffect(() => refreshGoogleIfStale(), []);
  const [openGoogle, setOpenGoogle] = useState<GoogleEvent | null>(null);
  const [anchor, setAnchor] = useSticky<Date>(
    "schedule.anchor",
    fromISO(paramDay || todayISO()),
  );
  /** One day pulled out of the week, or null for the whole week. */
  const [focusDay, setFocusDay] = useSticky<string | null>(
    "schedule.focusDay",
    paramDay || null,
  );

  const [editMeeting, setEditMeeting] = useState<Meeting | null>(null);
  const [newMeeting, setNewMeeting] = useState<{ date: string } | null>(null);
  const [editTask, setEditTask] = useState<Task | null>(null);
  const [editClass, setEditClass] = useState<ClassSlot | null>(null);
  const [editBirthday, setEditBirthday] = useState<Birthday | null>(null);

  // Deep links (#/schedule?view=missions, ?d=2026-07-30) must also work when we
  // are already on this screen. Keyed by a stable string so the effect does not
  // re-fire on every render.
  useEffect(() => {
    // A link to one day opens the week it sits in, with that day pulled out.
    if (paramDay) {
      setAnchor(fromISO(paramDay));
      setFocusDay(paramDay);
      setScope("week");
    }
  }, [paramDay]);

  const today = todayISO();
  const now = new Date();
  // A rolling week: seven days from the anchor (today, unless paged), so the
  // next week's days appear as this week's pass instead of the view going
  // empty on Friday.
  const weekFrom = fromISO(toISO(anchor));
  const week = Array.from({ length: 7 }, (_, i) => addDays(weekFrom, i));
  const days = week.map((d) => groupFor(data, settings, d));
  const anchorISO = toISO(anchor);

  const weekLabel = `${formatDayMonth(week[0])} – ${formatDayMonth(week[6])}`;
  const thisWeek = toISO(week[0]) <= today && today <= toISO(week[6]);
  const thisMonth =
    anchor.getFullYear() === now.getFullYear() && anchor.getMonth() === now.getMonth();

  /** The arrows move by whatever you are looking at: a week or a month. */
  const go = (delta: number) => {
    // Paging the week is a new week — the day you had pulled out is not in it.
    if (scope === "week") setFocusDay(null);
    setAnchor(
      scope === "month"
        ? addMonths(anchor, delta)
        : addDays(weekFrom, delta * 7),
    );
  };

  const headLabel =
    scope === "month"
      ? `${HE_MONTHS[anchor.getMonth()]} ${anchor.getFullYear()}`
      : thisWeek
        ? `השבוע · ${weekLabel}`
        : weekLabel;
  const onNow = scope === "month" ? thisMonth : thisWeek;

  /** A new event lands on the day you are looking at. */
  const draftDate =
    scope === "month" ? anchorISO : focusDay || (thisWeek ? today : toISO(week[0]));

  return (
    <div className="stack">
      {/* לו״ז is the calendar now — missions live in their own folders, reached
          from the home screen and the drawer. */}
      {/* Three zoom levels, the way a calendar app does it. */}
          <div className="scope-switch">
            <Segmented value={scope} onChange={setScope} options={SCOPES} />
          </div>

          <div className="row" style={{ gap: 6 }}>
            <button
              className="icon-btn ghost"
              onClick={() => go(-1)}
              aria-label={scope === "month" ? "חודש קודם" : "שבוע קודם"}
            >
              <IconChevronRight size={20} />
            </button>
            <button
              className={`chip grow ${onNow ? "on" : ""}`}
              style={{ justifyContent: "center" }}
              onClick={() => {
                setAnchor(new Date());
                setFocusDay(null);
              }}
            >
              {headLabel}
            </button>
            <button
              className="icon-btn ghost"
              onClick={() => go(1)}
              aria-label={scope === "month" ? "חודש הבא" : "שבוע הבא"}
            >
              <IconChevronLeft size={20} />
            </button>
          </div>

          {scope === "month" && hasAcademic && (
            <div className="month-mode">
              <Segmented
                value={monthMode}
                onChange={setMonthMode}
                options={[
                  { value: "all", label: "📅 הכול" },
                  { value: "academic", label: "🎓 אקדמי" },
                ]}
              />
            </div>
          )}

          {scope === "month" && hasAcademic && monthMode === "academic" ? (
            <AcademicMonth
              anchor={anchor}
              weekStart={settings.weekStart}
              today={today}
              focus={anchorISO}
              onPick={(iso) => setAnchor(fromISO(iso))}
            />
          ) : scope === "month" ? (
            <>
              <MonthGrid
                anchor={anchor}
                weekStart={settings.weekStart}
                today={today}
                focus={anchorISO}
                onPick={(iso) => setAnchor(fromISO(iso))}
              />
              <DayBlock
                group={groupFor(data, settings, anchor)}
                today={today}
                alone
                onOpenMeeting={setEditMeeting}
                onOpenTask={setEditTask}
                onOpenClass={setEditClass}
                onOpenBirthday={setEditBirthday}
                onOpenGoogle={setOpenGoogle}
                onNewMeeting={(d) => setNewMeeting({ date: d })}
                onOpenDay={() => {
                  setFocusDay(anchorISO);
                  setScope("week");
                }}
              />
            </>
          ) : (
            <>
              {/* The strip is the day switcher: tapping a day opens that day on
                  its own, and the same strip then moves you between the days. */}
              <DayStrip
                days={days}
                today={today}
                focus={focusDay}
                onPick={(iso) => setFocusDay(focusDay === iso ? null : iso)}
              />

              <WeekAgenda
                days={days}
                today={today}
                focus={focusDay}
                onClearFocus={() => setFocusDay(null)}
                onOpenMeeting={setEditMeeting}
                onOpenTask={setEditTask}
                onOpenClass={setEditClass}
                onOpenBirthday={setEditBirthday}
                onOpenGoogle={setOpenGoogle}
                onNewMeeting={(d) => setNewMeeting({ date: d })}
              />
            </>
          )}

      {(editMeeting || newMeeting) && (
        <MeetingEditor
          meeting={editMeeting || undefined}
          draftDate={newMeeting?.date}
          onClose={() => {
            setEditMeeting(null);
            setNewMeeting(null);
          }}
        />
      )}
      {editTask && <TaskEditor task={editTask} onClose={() => setEditTask(null)} />}
      {editClass && <ClassEditor slot={editClass} onClose={() => setEditClass(null)} />}
      {editBirthday && (
        <BirthdayEditor birthday={editBirthday} onClose={() => setEditBirthday(null)} />
      )}
      {openGoogle && <GoogleEventSheet event={openGoogle} onClose={() => setOpenGoogle(null)} />}

      <button
        className="fab"
        onClick={() => {
          setNewMeeting({ date: draftDate });
          toast.show("אירוע חדש", "📅");
        }}
        aria-label="אירוע חדש"
      >
        <IconPlus size={24} />
      </button>
    </div>
  );
}

/** The frame colour of a day with events: the topic of its first event that has one. */
function eventColor(data: AppData, meetings: Meeting[], google: GoogleEvent[] = []): string {
  const sorted = [...meetings].sort((a, b) => (a.startTime || "").localeCompare(b.startTime || ""));
  for (const m of sorted) {
    const area = data.areas.find((a) => a.id === m.areaId);
    if (area?.color) return area.color;
  }
  // No event of ours with a topic: the day wears its first Google calendar's colour.
  const g = google.find((e) => !e.allDay) ?? google[0];
  return (g && calendarOf(g)?.color) || "#38bdf8";
}

// ---------------------------------------------------------------------------
/** The seven days across the top — both the overview and the day switcher. */
function DayStrip({
  days,
  today,
  focus,
  onPick,
}: {
  days: DayGroup[];
  today: string;
  /** The day pulled out of the week, if any — tapping it again puts it back. */
  focus: string | null;
  onPick: (iso: string) => void;
}) {
  const data = useData();
  return (
    <div className="week-strip">
      {days.map((g) => {
        const busy = g.meetings.length + g.tasks.length + g.academic.length + g.google.length;
        const hasEvent = g.meetings.length + g.google.length > 0;
        const mark = g.holidays[0] || (g.birthdays.length ? null : undefined);
        return (
          <button
            key={g.iso}
            className={[
              "wk-day",
              g.iso === focus ? "on" : "",
              g.iso === today ? "today" : "",
              g.holidays.length || g.birthdays.length ? "marked" : "",
              hasEvent ? "has-event" : "",
            ]
              .filter(Boolean)
              .join(" ")}
            style={{
              ...(mark
                ? { ["--mark" as string]: HOLIDAY_COLOR[mark.kind] }
                : g.birthdays.length
                  ? { ["--mark" as string]: "#f472b6" }
                  : undefined),
              ...(hasEvent
                ? { ["--ev" as string]: eventColor(data, g.meetings, g.google) }
                : undefined),
            }}
            onClick={() => onPick(g.iso)}
            aria-pressed={g.iso === focus}
            aria-label={`${dayName(g.date)} ${g.date.getDate()}`}
          >
            <span className="wk-dow">{DOW_LETTERS[g.date.getDay()]}</span>
            <span className="wk-num">{g.date.getDate()}</span>
            {g.holidays.length || g.birthdays.length ? (
              <span className="wk-mark">
                {g.holidays[0]?.emoji || "🎂"}
              </span>
            ) : (
              <span className={`wk-dot ${busy ? "busy" : ""}`} />
            )}
          </button>
        );
      })}
    </div>
  );
}

const DOW_LETTERS = ["א", "ב", "ג", "ד", "ה", "ו", "ש"];

/**
 * A month at a glance: six weeks of cells, each with its date and up to three
 * dots coloured by the topic of what is on it. Tapping a day selects it and the
 * block underneath fills in — the same pattern a calendar app uses, so nothing
 * has to be learned.
 */
function MonthGrid({
  anchor,
  weekStart,
  today,
  focus,
  onPick,
}: {
  anchor: Date;
  weekStart: number;
  today: string;
  focus: string;
  onPick: (iso: string) => void;
}) {
  const data = useData();
  const month = anchor.getMonth();
  const first = new Date(anchor.getFullYear(), month, 1);
  const start = startOfWeek(first, weekStart);

  // Six rows always fit a month; drop the last one when it is entirely spill-over.
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const rows = cells[35].getMonth() === month ? 42 : 35;

  return (
    <div>
      <div className="mo-dows">
        {Array.from({ length: 7 }, (_, i) => (
          <span className="mo-dow" key={i}>
            {DOW_LETTERS[(weekStart + i) % 7]}
          </span>
        ))}
      </div>
      <div className="month-grid">
        {cells.slice(0, rows).map((d) => {
          const iso = toISO(d);
          const items = [
            ...meetingsForDate(data, iso),
            ...tasksForDate(data, iso).filter((t) => !t.done),
          ];
          const holiday = holidaysOn(iso)[0];
          const dayMeetings = meetingsForDate(data, iso);
          const dayGoogle = googleOn(iso);
          const hasEvent = dayMeetings.length + dayGoogle.length > 0;
          const hasBirthday =
            birthdaysOn(data, iso).length > 0 || hebrewBirthdaysOn(data, iso).length > 0;
          const allDots = [
            ...academicOn(iso).map((a) => KIND_META[a.kind].color),
            ...items.map((it) => {
              const area = data.areas.find((a) => a.id === it.areaId);
              return area?.color || "var(--area-none)";
            }),
            ...dayGoogle.map((e) => calendarOf(e)?.color || "#4285f4"),
          ];
          const dots = allDots.slice(0, 3);
          return (
            <button
              key={iso}
              className={[
                "mo-day",
                d.getMonth() === month ? "" : "out",
                iso === today ? "today" : "",
                iso === focus ? "on" : "",
                holiday || hasBirthday ? "holiday" : "",
                hasEvent ? "has-event" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              style={{
                ...(holiday
                  ? { ["--mark" as string]: HOLIDAY_COLOR[holiday.kind] }
                  : hasBirthday
                    ? { ["--mark" as string]: "#f472b6" }
                    : undefined),
                ...(hasEvent
                  ? { ["--ev" as string]: eventColor(data, dayMeetings, dayGoogle) }
                  : undefined),
              }}
              title={holiday?.title || (hasBirthday ? "יום הולדת" : undefined)}
              onClick={() => onPick(iso)}
              aria-pressed={iso === focus}
              aria-label={`${dayName(d)} ${d.getDate()}${items.length ? ` · ${items.length}` : ""}`}
            >
              <span className="mo-num">{d.getDate()}</span>
              <span className="mo-dots">
                {dots.map((c, i) => (
                  <i key={i} style={{ ["--d" as string]: c }} />
                ))}
                {allDots.length > 3 && <b className="mo-more">+</b>}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * One day: its events and its missions in the order they happen.
 *
 * `alone` marks the single-day view — there the day is always drawn, even when
 * it is empty, because it is the whole screen. Inside the week it is dropped
 * when empty (the strip already shows the day has nothing on it).
 */
function DayBlock({
  group,
  today,
  alone,
  onOpenMeeting,
  onOpenTask,
  onOpenClass,
  onOpenBirthday,
  onOpenGoogle,
  hideTasks,
  hideClasses,
}: {
  group: DayGroup;
  today: string;
  alone?: boolean;
  onOpenMeeting: (m: Meeting) => void;
  onOpenTask: (t: Task) => void;
  onOpenClass: (c: ClassSlot) => void;
  onOpenBirthday: (b: Birthday) => void;
  onOpenGoogle: (e: GoogleEvent) => void;
  onNewMeeting: (iso: string) => void;
  /** Shown in the month view: jump from the day's summary into its own screen. */
  onOpenDay?: () => void;
  /** Week view: this day's missions are shown in the shared bar instead. */
  hideTasks?: boolean;
  /** Week view: the timetable shows on today only, not on every day ahead. */
  hideClasses?: boolean;
}) {
  const data = useData();
  // In the week view only today keeps its missions inline; the other days'
  // missions are gathered into one bar below, so the calendar reads as a
  // calendar and the to-do list does not take it over.
  const tasks = hideTasks ? [] : group.tasks;
  const classes = hideClasses ? [] : group.classes;
  const count =
    group.meetings.length + group.google.length + tasks.length + classes.length + group.academic.length;
  const marks = group.holidays.length + group.birthdays.length;
  // Our events and Google's are one timeline: all-day first, then by the clock.
  const events = [
    ...group.meetings.map((m) => ({
      key: m.id,
      at: m.startTime || "",
      el: (
        <MeetingRow
          key={m.id}
          meeting={m}
          area={data.areas.find((a) => a.id === m.areaId)}
          onOpen={onOpenMeeting}
        />
      ),
    })),
    ...group.google.map((e) => ({
      key: e.id,
      at: e.allDay ? "" : e.time || "",
      el: <GoogleRow key={e.id} event={e} onOpen={onOpenGoogle} />,
    })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  return (
    <div
      className={`day-group ${group.iso === today ? "today" : ""}`}
      id={`day-${group.iso}`}
    >
      {/* Just the day — Gregorian and Hebrew. Adding goes through the + button. */}
      <div className="day-head">
        <span className="day-name">{dayLabel(group.iso, group.date, today)}</span>
        <span className="day-heb">{hebrewDateLabel(group.iso)}</span>
      </div>

      <AllDayStrip iso={group.iso} onOpenBirthday={onOpenBirthday} />

      {count === 0 ? (
        marks > 0 ? null : (
        <p className="tiny faint center" style={{ margin: "2px 0 0" }}>
          {alone
            ? "היום הזה פנוי. אפשר להוסיף אירוע, או פשוט ליהנות מהשקט."
            : "אין כלום היום — שקט, או הזדמנות להתקדם במשהו גדול."}
        </p>
        )
      ) : (
        <div className="stack" style={{ gap: 8 }}>
          {/* Deadlines first: they are the one thing on a day that cannot move. */}
          {group.academic.length > 0 && (
            <>
              <ul className="day-acad">
                {group.academic.map((a) => (
                  <AcademicRow key={a.uid} item={a} />
                ))}
              </ul>
            </>
          )}
          {/* Three different things live on a day. Say which is which. */}
          {classes.length > 0 && (
            <>
              {classes.map((c) => (
                <ClassRow key={c.id} slot={c} onOpen={onOpenClass} />
              ))}
            </>
          )}
          {events.map((e) => e.el)}
          {tasks.length > 0 && (
            <>
              {tasks.map((t) => (
                <TaskRow
                  key={t.id}
                  task={t}
                  area={data.areas.find((a) => a.id === t.areaId)}
                  onOpen={onOpenTask}
                />
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * One week, day by day. Everything that happens on a day reads in one place —
 * its events and its missions together. Empty days are skipped (the strip above
 * already shows they are empty) except today.
 */
function WeekAgenda({
  days,
  today,
  focus,
  onClearFocus,
  onOpenMeeting,
  onOpenTask,
  onOpenClass,
  onOpenBirthday,
  onOpenGoogle,
  onNewMeeting,
}: {
  days: DayGroup[];
  today: string;
  focus: string | null;
  onClearFocus: () => void;
  onOpenMeeting: (m: Meeting) => void;
  onOpenTask: (t: Task) => void;
  onOpenClass: (c: ClassSlot) => void;
  onOpenBirthday: (b: Birthday) => void;
  onOpenGoogle: (e: GoogleEvent) => void;
  onNewMeeting: (iso: string) => void;
}) {
  // One day picked out of the strip: show it whole — its classes, its events
  // and its missions — with a way back to the week. This is what the old יום
  // tab did, without being a tab.
  const picked = focus ? days.find((g) => g.iso === focus) : undefined;
  if (picked) {
    return (
      <>
        <button className="chip block" onClick={onClearFocus} style={{ justifyContent: "center" }}>
          כל השבוע
        </button>
        <DayBlock
          group={picked}
          today={today}
          alone
          onOpenMeeting={onOpenMeeting}
          onOpenTask={onOpenTask}
          onOpenClass={onOpenClass}
          onOpenBirthday={onOpenBirthday}
          onOpenGoogle={onOpenGoogle}
          onNewMeeting={onNewMeeting}
        />
      </>
    );
  }

  // A week you are living in starts where you are: Monday's events and
  // missions are not what "this week" means on Thursday. A week you navigated
  // back to is a different question — there you asked to see it, so all seven
  // days stay.
  //
  // A day is listed when something is ON it — a mission, an event, a class or
  // a birthday. A holiday alone does not earn a day its own block; it still
  // shows as a chip on the days that are listed.
  const past = days[days.length - 1].iso < today;
  const shown = days.filter(
    (g) =>
      (past || g.iso >= today) &&
      (g.tasks.length > 0 ||
        g.meetings.length > 0 ||
        g.google.length > 0 ||
        g.academic.length > 0 ||
        (g.iso === today && g.classes.length > 0) ||
        g.birthdays.length > 0),
  );

  if (shown.length === 0) {
    return (
      <Empty
        emoji="🗓️"
        title="שבוע פנוי"
        text="כל אירוע ומשימה עם תאריך יופיעו כאן, ביום שלהם."
      />
    );
  }

  // Each day carries its own missions, under its events — one place per day.
  return (
    <>
      {shown.map((g) => (
        <DayBlock
          key={g.iso}
          group={g}
          today={today}
          hideClasses={g.iso !== today}
          onOpenMeeting={onOpenMeeting}
          onOpenTask={onOpenTask}
          onOpenClass={onOpenClass}
          onOpenBirthday={onOpenBirthday}
          onOpenGoogle={onOpenGoogle}
          onNewMeeting={onNewMeeting}
        />
      ))}
    </>
  );
}
