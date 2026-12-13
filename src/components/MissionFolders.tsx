import { useState } from "react";
import { actions, useData } from "../lib/store";
import { navigate } from "../lib/router";
import { useSticky } from "../lib/sticky";
import type { Area, Priority, Task } from "../lib/types";
import { sortTasks } from "../lib/selectors";
import {
  PRIORITY_COLOR,
  PRIORITY_LABEL,
  addDaysISO,
  areaVars,
  gradAttr,
  todayISO,
} from "../lib/util";
import { Empty, SectionTitle, useToast } from "./ui";
import { TaskRow } from "./rows";
import { DoneTasksSheet } from "./DoneSheets";
import { TaskEditor } from "./TaskEditor";
import { IconChevronLeft, IconEdit, IconGrid, IconPlus } from "./icons";
import "./home.css";

/** The two folders that are not a topic of their own. */
export const ALL_FOLDER = "all";
export const NO_AREA_FOLDER = "none";

export interface Folder {
  id: string;
  name: string;
  icon: string;
  area?: Area;
  open: number;
}

/**
 * Missions filed by topic. `all` is every open mission, `none` the ones with no
 * topic; everything else is one life area.
 */
export function folders(
  areas: Area[],
  tasks: Task[],
  opts: { includeEmpty?: boolean } = {},
): Folder[] {
  const open = tasks.filter((t) => !t.done);
  const list: Folder[] = [...areas]
    .sort((a, b) => a.order - b.order)
    .map((a) => ({
      id: a.id,
      name: a.name,
      icon: a.icon,
      area: a,
      open: open.filter((t) => t.areaId === a.id).length,
    }))
    .filter((f) => opts.includeEmpty || f.open > 0);

  const loose = open.filter((t) => !t.areaId || !areas.some((a) => a.id === t.areaId)).length;
  if (loose > 0 || opts.includeEmpty) {
    list.push({ id: NO_AREA_FOLDER, name: "ללא תחום", icon: "📥", open: loose });
  }
  return list;
}

export function tasksInFolder(tasks: Task[], areas: Area[], folderId: string): Task[] {
  if (folderId === ALL_FOLDER) return tasks;
  if (folderId === NO_AREA_FOLDER) {
    return tasks.filter((t) => !t.areaId || !areas.some((a) => a.id === t.areaId));
  }
  return tasks.filter((t) => t.areaId === folderId);
}

// ---------------------------------------------------------------------------
/**
 * רשימת המשימות on the home screen: one wide card for everything, then a
 * card per topic in its own colour — how many are open, and what is urgent
 * (late, or due today). The head folds it away with a soft animation.
 */
export function FolderGrid() {
  const data = useData();
  // Only topics that actually hold something. An empty card is a drawer with
  // nothing in it — it belongs in תחומי החיים, not here.
  const list = folders(data.areas, data.tasks);
  const today = todayISO();
  const openTasks = data.tasks.filter((t) => !t.done);
  const lateOf = (ts: Task[]) => ts.filter((t) => t.dueDate && t.dueDate < today).length;
  const todayOf = (ts: Task[]) => ts.filter((t) => t.dueDate === today).length;
  // Sticky, not local: the home screen unmounts every time you leave it, and
  // a section that reopens itself is not really closable.
  const [open, setOpen] = useSticky("home.lists", true);

  const allLate = lateOf(openTasks);
  const allToday = todayOf(openTasks);

  return (
    <section className={`tl ${open ? "open" : ""}`}>
      <div className="tl-head">
        <button className="tl-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
          <b>רשימת המשימות</b>
          <span className="tl-sum">{openTasks.length} פתוחות</span>
          <span className="tl-chev" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="m5 9 7 7 7-7" />
            </svg>
          </span>
        </button>
        <button className="tl-edit" onClick={() => navigate("/lists")} aria-label="עריכת הרשימות">
          <IconEdit size={16} />
        </button>
      </div>

      <div className="tl-fold" aria-hidden={!open}>
        <div className="tl-fold-inner">
          {list.length === 0 ? (
            <p className="tiny faint center" style={{ margin: "8px 0 0" }}>
              כל משימה שתשייך לתחום תיאסף לרשימה שלו — וכאן יופיע כרטיס לכל אחת.
            </p>
          ) : (
            <div className="tl-body">
              <button className="tl-all" onClick={() => navigate(`/missions/${ALL_FOLDER}`)}>
                <span className="tl-all-ico">
                  <IconGrid size={20} />
                </span>
                <span className="tl-all-text">
                  <b>כל המשימות</b>
                  <span>
                    {allToday > 0 ? `${allToday} להיום` : "אין להיום"}
                    {allLate > 0 && <em> · {allLate} באיחור</em>}
                  </span>
                </span>
                <span className="tl-all-num">{openTasks.length}</span>
                <IconChevronLeft size={18} />
              </button>

              <div className="tl-grid">
                {list.map((f) => {
                  const mine = tasksInFolder(openTasks, data.areas, f.id);
                  const late = lateOf(mine);
                  const due = todayOf(mine);
                  return (
                    <button
                      key={f.id}
                      className="tl-card"
                      style={areaVars(f.area)}
                      onClick={() => navigate(`/missions/${f.id}`)}
                    >
                      <span className="tl-card-top">
                        <span className="tl-emoji">{f.icon}</span>
                        <span className="tl-num">{f.open}</span>
                      </span>
                      <span className="tl-name">{f.name}</span>
                      <span className="tl-meta">
                        {late > 0 && <em>{late} באיחור</em>}
                        {late > 0 && due > 0 && " · "}
                        {due > 0 && `${due} להיום`}
                        {!late && !due && "בלי לחץ היום"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
/** One folder, opened: everything filed under that topic, by when it is due. */
export function MissionFolderView({ folderId }: { folderId: string }) {
  const data = useData();
  const toast = useToast();
  const [editTask, setEditTask] = useState<Task | null>(null);
  const [adding, setAdding] = useState(false);
  const [quick, setQuick] = useState("");
  const [quickWhen, setQuickWhen] = useState<"today" | "tomorrow" | "none">("today");
  const [quickPriority, setQuickPriority] = useState<Priority>(2);
  const [showDone, setShowDone] = useState(false);
  const today = todayISO();

  const area = data.areas.find((a) => a.id === folderId);
  const mine = tasksInFolder(data.tasks, data.areas, folderId);

  const open = mine.filter((t) => !t.done);
  const overdue = open.filter((t) => t.dueDate && t.dueDate < today).sort(sortTasks);
  const todays = open.filter((t) => t.dueDate === today).sort(sortTasks);
  const later = open.filter((t) => t.dueDate && t.dueDate > today).sort(sortTasks);
  const undated = open.filter((t) => !t.dueDate).sort(sortTasks);
  const done = mine
    .filter((t) => t.done)
    .sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));

  const title =
    folderId === ALL_FOLDER ? "כל המשימות" : area ? area.name : "ללא תחום";
  const icon = folderId === ALL_FOLDER ? "🗂️" : area ? area.icon : "📥";
  /** A new mission here belongs to this folder's topic, not to no topic. */
  const draftArea = area ? area.id : undefined;

  const quickAdd = () => {
    const t = quick.trim();
    if (!t) return;
    actions.addTask({
      title: t,
      scope: quickWhen === "none" ? "week" : "day",
      priority: quickPriority,
      areaId: draftArea,
      dueDate:
        quickWhen === "today"
          ? today
          : quickWhen === "tomorrow"
            ? addDaysISO(today, 1)
            : undefined,
      reminder: "at",
      repeat: "none",
    });
    setQuick("");
    setQuickWhen("today");
    setQuickPriority(2);
    toast.show("נוספה משימה", "✅");
  };

  const list = (items: Task[]) => (
    <div className="stack" style={{ gap: 8 }}>
      {items.map((t) => (
        <TaskRow
          key={t.id}
          task={t}
          area={data.areas.find((a) => a.id === t.areaId)}
          onOpen={setEditTask}
          showDate
        />
      ))}
    </div>
  );

  return (
    <div className="stack" style={area ? areaVars(area) : undefined}>
      <div className="folder-hero" data-grad={gradAttr(area)}>
        <span className="folder-hero-ico">{icon}</span>
        <div className="grow" style={{ minWidth: 0 }}>
          <h1 style={{ fontSize: 20 }}>{title}</h1>
          <p className="small muted" style={{ marginTop: 2 }}>
            {open.length ? `${open.length} משימות פתוחות` : "אין משימות פתוחות"}
          </p>
        </div>
      </div>

      <div className="quick-add">
        <input
          value={quick}
          onChange={(e) => setQuick(e.target.value)}
          placeholder={`משימה חדשה ב${title}…`}
          onKeyDown={(e) => {
            if (e.key === "Enter") quickAdd();
          }}
          aria-label="הוספת משימה"
        />
        <button className="icon-btn" onClick={quickAdd} aria-label="הוספה">
          <IconPlus size={19} />
        </button>
      </div>

      {/* When and how urgent, before it is even saved — the same two taps the
          home screen offers. */}
      {quick.trim().length > 0 && (
        <div className="quick-extra">
          <div className="row wrap" style={{ gap: 6 }}>
            {(
              [
                ["today", "היום"],
                ["tomorrow", "מחר"],
                ["none", "ללא תאריך"],
              ] as Array<["today" | "tomorrow" | "none", string]>
            ).map(([v, label]) => (
              <button
                key={v}
                className={`chip sm ${quickWhen === v ? "on" : ""}`}
                onClick={() => setQuickWhen(v)}
                aria-pressed={quickWhen === v}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="row wrap" style={{ gap: 6 }}>
            {([3, 2, 1] as Priority[]).map((p) => (
              <button
                key={p}
                className={`chip sm ${quickPriority === p ? "on" : ""}`}
                onClick={() => setQuickPriority(p)}
                aria-pressed={quickPriority === p}
              >
                <span className="prio-dot" style={{ background: PRIORITY_COLOR[p] }} />
                {PRIORITY_LABEL[p]}
              </button>
            ))}
          </div>
        </div>
      )}

      {overdue.length > 0 && (
        <>
          <SectionTitle title="⏰ באיחור" count={overdue.length} />
          {list(overdue)}
        </>
      )}

      {todays.length > 0 && (
        <>
          <SectionTitle title="היום" count={todays.length} />
          {list(todays)}
        </>
      )}

      {later.length > 0 && (
        <>
          <SectionTitle title="בהמשך" count={later.length} />
          {list(later)}
        </>
      )}

      {undated.length > 0 &&
        (folderId === ALL_FOLDER ? (
          /* In "כל המשימות" the undated pile is the longest list in the app.
             Split it by the list each one belongs to, or it reads as one wall
             of things with no shape. */
          <>
            <SectionTitle title="ללא תאריך" count={undated.length} />
            {folders(data.areas, undated, { includeEmpty: false }).map((f) => {
              const mine2 = tasksInFolder(undated, data.areas, f.id);
              if (!mine2.length) return null;
              return (
                <div className="stack" style={{ gap: 8 }} key={f.id}>
                  <div
                    className="undated-group"
                    data-grad={gradAttr(f.area)}
                    style={areaVars(f.area)}
                  >
                    <span className="undated-ico">{f.icon}</span>
                    <span className="grow">{f.name}</span>
                    <span className="tiny faint tabular">{mine2.length}</span>
                  </div>
                  {list(mine2)}
                </div>
              );
            })}
          </>
        ) : (
          <>
            <SectionTitle title="ללא תאריך" count={undated.length} />
            {list(undated)}
          </>
        ))}

      {open.length === 0 && (
        <Empty
          emoji={icon}
          title="הרשימה ריקה"
          text="כל משימה שתשייך לתחום הזה תופיע כאן."
          action={
            <button className="btn primary" onClick={() => setAdding(true)}>
              משימה ראשונה
            </button>
          }
        />
      )}

      {/* Finished missions open in their own screen, by the day they were done. */}
      {done.length > 0 && (
        <button className="done-door" onClick={() => setShowDone(true)}>
          <span>✅</span>
          <span className="grow">משימות שהושלמו ברשימה הזו</span>
          <span className="count">{done.length}</span>
        </button>
      )}
      {showDone && (
        <DoneTasksSheet
          folderId={folderId}
          title={folderId === ALL_FOLDER ? "משימות שהושלמו" : `הושלמו · ${title}`}
          onClose={() => setShowDone(false)}
        />
      )}

      <button className="fab" onClick={() => setAdding(true)} aria-label="משימה חדשה">
        <IconPlus size={24} />
      </button>

      {(adding || editTask) && (
        <TaskEditor
          task={editTask || undefined}
          draft={{ areaId: draftArea, dueDate: today, scope: "day" }}
          onClose={() => {
            setAdding(false);
            setEditTask(null);
          }}
        />
      )}
    </div>
  );
}
