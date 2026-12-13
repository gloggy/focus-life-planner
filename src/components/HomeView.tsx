import { useState } from "react";
import { actions, useData, useSettings } from "../lib/store";
import { navigate } from "../lib/router";
import { useSticky } from "../lib/sticky";
import type { Priority, Task } from "../lib/types";
import { overdueTasks, tasksForDate } from "../lib/selectors";
import {
  PRIORITY_COLOR,
  PRIORITY_LABEL,
  addDaysISO,
  toISO,
  todayISO,
} from "../lib/util";
import { SectionTitle, useToast } from "./ui";
import { TaskRow } from "./rows";
import { SortableTasks } from "./SortableTasks";
import { TaskEditor } from "./TaskEditor";
import { FolderGrid } from "./MissionFolders";
import { HomeTracking } from "./HomeTracking";
import { DoneTasksSheet } from "./DoneSheets";
import { AllDayStrip } from "./AllDay";
import { DigestCard, useDigestFresh } from "./Digest";
import { IconCheck, IconPlus } from "./icons";
import { AreaCircles } from "./pickers";
import "./home.css";

export function HomeView() {
  const data = useData();
  const settings = useSettings();
  const toast = useToast();
  const today = todayISO();
  const tomorrow = addDaysISO(today, 1);

  // Two tabs: what to do, and what is being watched (מעקב + דוח הבוקר).
  // Sticky, so coming back to the home screen lands where you left it.
  const [tab, setTab] = useSticky<"missions" | "tracking">("home.tab", "missions");
  const digestFresh = useDigestFresh();
  const [editTask, setEditTask] = useState<Task | null>(null);
  const [newTask, setNewTask] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const [quickTitle, setQuickTitle] = useState("");
  const [quickPriority, setQuickPriority] = useState<Priority>(2);
  const [quickArea, setQuickArea] = useState<string | undefined>(undefined);
  // Evening = planning mode: from 18:00 the quick-add targets tomorrow,
  // because that is when tomorrow actually gets planned.
  const [target, setTarget] = useState<"today" | "tomorrow">(() =>
    new Date().getHours() >= 18 ? "tomorrow" : "today",
  );

  // Anything finished today belongs on today's screen — including a task that
  // was due last week and only got done now. Credit is for when you did it.
  const finishedToday = (t: Task) =>
    t.done && !!t.completedAt && toISO(new Date(t.completedAt)) === today;
  const openToday = tasksForDate(data, today).filter((t) => !t.done);
  const doneToday = data.tasks
    .filter((t) => finishedToday(t) || (t.done && t.dueDate === today))
    .sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));
  const todayCount = openToday.length + doneToday.length;
  const tomorrows = tasksForDate(data, tomorrow).filter((t) => !t.done);
  const overdue = overdueTasks(data);
  const doneTotal = data.tasks.filter((t) => t.done).length;
  const watching = data.trackItems.filter((t) => !t.done).length;

  // Worth nagging about only once there is something to lose.
  const stuff =
    data.tasks.length + data.journal.length + data.notes.length + data.goals.length;
  const needsBackup =
    stuff >= 10 &&
    (!settings.lastBackupAt || Date.now() - settings.lastBackupAt > 7 * 86_400_000);

  const quickAdd = () => {
    const title = quickTitle.trim();
    if (!title) return;
    actions.addTask({
      title,
      scope: "day",
      priority: quickPriority,
      areaId: quickArea,
      dueDate: target === "today" ? today : tomorrow,
      reminder: "at",
      repeat: "none",
    });
    setQuickTitle("");
    setQuickPriority(2);
    setQuickArea(undefined);
    toast.show(target === "today" ? "נוסף למשימות היום" : "נוסף לתוכנית של מחר", "✅");
  };

  return (
    <div className="stack">
      {/* A backup you have to remember is a backup you will not have. Once a
          week — and only once anything worth losing exists — the app asks. */}
      {needsBackup && (
        <button className="backup-nudge" onClick={() => navigate("/settings")}>
          <span className="backup-ico">💾</span>
          <span className="grow" style={{ minWidth: 0 }}>
            <span className="row-title">
              {settings.lastBackupAt ? "עבר שבוע מהגיבוי האחרון" : "עוד אין גיבוי"}
            </span>
            <span className="tiny faint" style={{ display: "block" }}>
              הפעלת גיבוי אוטומטי בהגדרות — פעם אחת, ומאז זה קורה לבד.
            </span>
          </span>
        </button>
      )}

      <div className="home-tabs" role="tablist">
        <button
          className={`home-tab ${tab === "missions" ? "on" : ""}`}
          onClick={() => setTab("missions")}
          role="tab"
          aria-selected={tab === "missions"}
        >
          <span>משימות</span>
          {openToday.length > 0 && <span className="home-tab-count">{openToday.length}</span>}
        </button>
        <button
          className={`home-tab ${tab === "tracking" ? "on" : ""}`}
          onClick={() => setTab("tracking")}
          role="tab"
          aria-selected={tab === "tracking"}
        >
          <span>מעקב</span>
          {watching > 0 && <span className="home-tab-count">{watching}</span>}
          {digestFresh && <span className="home-tab-dot" aria-label="דוח בוקר חדש" />}
        </button>
      </div>

      {tab === "tracking" ? (
        <div className="stack home-pane" key="tracking">
          {/* The morning mail report, when this phone is connected to one. */}
          <DigestCard />
          {/* ---- what is being kept an eye on, and the numbers ---- */}
          <HomeTracking />
        </div>
      ) : (
      <div className="stack home-pane" key="missions">
      {/* Whatever owns today — a חג, a birthday — before anything you planned. */}
      <AllDayStrip iso={today} />

      {/* ---- daily missions ---- */}
      <div className="quick-add">
        <button
          className={`chip sm ${target === "tomorrow" ? "on" : ""}`}
          style={{ flex: "none" }}
          onClick={() => setTarget((t) => (t === "today" ? "tomorrow" : "today"))}
          aria-label="בחירת יום למשימה"
        >
          {target === "today" ? "היום" : "מחר 🌙"}
        </button>
        <input
          value={quickTitle}
          onChange={(e) => setQuickTitle(e.target.value)}
          placeholder={target === "today" ? "מה על הפרק היום?" : "מה מתוכנן למחר?"}
          onKeyDown={(e) => {
            if (e.key === "Enter") quickAdd();
          }}
          aria-label="הוספת משימה מהירה"
        />
        <button className="icon-btn" onClick={quickAdd} aria-label="הוספה">
          <IconPlus size={19} />
        </button>
      </div>

      {/* Priority and topic, only once there is something to file. Two taps
          on the way in beat opening the editor afterwards. */}
      {quickTitle.trim().length > 0 && (
        <div className="quick-extra">
          {/* The same two bars as מעקב: every topic as a circle, then the
              priority as three wide buttons — one gesture to learn, not two. */}
          {data.areas.length > 0 && (
            <AreaCircles areas={data.areas} value={quickArea} onChange={setQuickArea} />
          )}
          <div className="row" style={{ gap: 6 }}>
            {([3, 2, 1] as Priority[]).map((p) => (
              <button
                key={p}
                className={`chip grow ${quickPriority === p ? "on" : ""}`}
                style={
                  quickPriority === p
                    ? {
                        justifyContent: "center",
                        background: `${PRIORITY_COLOR[p]}22`,
                        borderColor: PRIORITY_COLOR[p],
                        color: "var(--text)",
                      }
                    : { justifyContent: "center" }
                }
                onClick={() => setQuickPriority(p)}
                aria-pressed={quickPriority === p}
              >
                <span className="dot" style={{ background: PRIORITY_COLOR[p] }} />
                {PRIORITY_LABEL[p]}
              </button>
            ))}
          </div>
        </div>
      )}

      {target === "tomorrow" && tomorrows.length === 0 && (
        <p className="tiny faint" style={{ marginTop: -6, marginInlineStart: 4 }}>
          תכנון הערב 🌙 — זרוק לכאן את המשימות של מחר ותתעורר עם יום מסודר.
        </p>
      )}

      {overdue.length > 0 && (
        <>
          <SectionTitle title="⏰ באיחור" count={overdue.length} />
          <div className="stack" style={{ gap: 8 }}>
            {overdue.map((t) => (
              <TaskRow
                key={t.id}
                task={t}
                area={data.areas.find((a) => a.id === t.areaId)}
                onOpen={setEditTask}
                showDate
              />
            ))}
          </div>
        </>
      )}

      <SectionTitle
        title="היום"
        count={todayCount ? `${doneToday.length}/${todayCount}` : undefined}
        action={
          <span className="row" style={{ gap: 6 }}>
            <button
              className="done-pill"
              onClick={() => setShowDone(true)}
              aria-label={`משימות שהושלמו: ${doneTotal}`}
            >
              <span className="done-pill-ico">
                <IconCheck size={12} />
              </span>
              הושלמו
              {doneTotal > 0 && <span className="done-pill-count">{doneTotal}</span>}
            </button>
            <button className="add-btn" onClick={() => setNewTask(true)}>
              + משימה
            </button>
          </span>
        }
      />

      {todayCount === 0 ? (
        /* Nothing today is not a problem worth a whole panel — it is a reason
           to look at the week. */
        <button
          className="btn ghost sm block"
          onClick={() => navigate("/missions/all")}
        >
          📆 אין משימות להיום — לכל המשימות
        </button>
      ) : (
        <>
          <SortableTasks tasks={openToday} areas={data.areas} onOpen={setEditTask} />
          {openToday.length > 1 && (
            <p className="tiny faint center" style={{ marginTop: -2 }}>
              ⠿ גרירה מהידית מסדרת את המשימות לפי מה שחשוב עכשיו
            </p>
          )}
          {doneToday.length > 0 && (
            <div className="stack" style={{ gap: 8, opacity: 0.65 }}>
              {doneToday.map((t) => (
                <TaskRow
                  key={t.id}
                  task={t}
                  area={data.areas.find((a) => a.id === t.areaId)}
                  onOpen={setEditTask}
                />
              ))}
            </div>
          )}
        </>
      )}

      {/* ---- tomorrow's plan ---- */}
      {tomorrows.length > 0 && (
        <>
          <SectionTitle title="מחר 🌙" count={tomorrows.length} />
          <SortableTasks tasks={tomorrows} areas={data.areas} onOpen={setEditTask} />
        </>
      )}

      {/* ---- missions filed by topic ---- */}
      <FolderGrid />
      </div>
      )}

      {showDone && <DoneTasksSheet onClose={() => setShowDone(false)} />}

      {(newTask || editTask) && (
        <TaskEditor
          task={editTask || undefined}
          draft={{ dueDate: target === "today" ? today : tomorrow, scope: "day" }}
          onClose={() => {
            setNewTask(false);
            setEditTask(null);
          }}
        />
      )}
    </div>
  );
}
