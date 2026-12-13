import { useState, type ReactNode } from "react";
import type { Priority, ReminderOffset, Repeat, Subtask, Task, TaskScope, TaskStage } from "../lib/types";
import { STAGE_EMOJI, STAGE_LABEL } from "../lib/types";
import { actions, useData } from "../lib/store";
import {
  PRIORITY_LABEL,
  REMINDER_LABEL,
  REPEAT_LABEL,
  isPast,
  nextFridayISO,
  relativeDay,
} from "../lib/util";
import { Sheet } from "./Sheet";
import { ConfirmButton, Field, useToast } from "./ui";
import { AreaCircles, DatePicker, PriorityPicker } from "./pickers";
import { applyReminders } from "../lib/notifications";
import { IconChevronDown } from "./icons";

export interface TaskDraft {
  title?: string;
  dueDate?: string;
  scope?: TaskScope;
  areaId?: string;
  goalId?: string;
}

/**
 * Create/edit sheet for a task. Pass `task` to edit, or `draft` to prefill a
 * new one (e.g. the day you tapped in the schedule).
 */
export function TaskEditor({
  task,
  draft,
  onClose,
}: {
  task?: Task;
  draft?: TaskDraft;
  onClose: () => void;
}) {
  const data = useData();
  const toast = useToast();
  const editing = !!task;
  // Opening an existing task shows what it is, not a wall of form fields.
  // Editing is a deliberate second step.
  const [mode, setMode] = useState<"view" | "edit">(task ? "view" : "edit");

  const [title, setTitle] = useState(task?.title ?? draft?.title ?? "");
  const [notes, setNotes] = useState(task?.notes ?? "");
  const [areaId, setAreaId] = useState<string | undefined>(task?.areaId ?? draft?.areaId);
  const [priority, setPriority] = useState<Priority>(task?.priority ?? 2);
  const [stage, setStage] = useState<TaskStage>(task?.stage ?? "todo");
  const [dueDate, setDueDate] = useState<string | undefined>(
    task?.dueDate ?? draft?.dueDate,
  );
  // Creating a task is five decisions and done. Everything that used to live
  // under "מאפיינים מתקדמים" has no control here any more — but an existing
  // task keeps whatever it already had, so opening one to fix a typo does not
  // quietly wipe its time, its steps or the goal it belongs to.
  const dueTime = task?.dueTime ?? "";
  const estMinutes = task?.estMinutes?.toString() ?? "";
  const goalId = task?.goalId ?? draft?.goalId;
  // No "חוזרת" control in the form any more; an existing task keeps its own.
  const repeat: Repeat = task?.repeat ?? "none";
  const [notesOpen, setNotesOpen] = useState(false);
  const subtasks: Subtask[] = task?.subtasks ?? [];

  const canSave = title.trim().length > 0;

  const save = () => {
    if (!canSave) return;
    const payload = {
      title: title.trim(),
      notes: notes.trim() || undefined,
      areaId,
      goalId,
      // Derived, now that the day/week switch is gone: a mission due on the
      // coming Friday (the "השבוע" chip) is the weekly kind, anything else is
      // a day's mission. Editing an existing task keeps what it already was
      // unless its date moved onto or off that Friday.
      scope: dueDate === nextFridayISO() ? ("week" as TaskScope) : ("day" as TaskScope),
      priority,
      stage: stage === "todo" ? undefined : stage,
      dueDate,
      dueTime: dueTime || undefined,
      estMinutes: estMinutes ? Number(estMinutes) : undefined,
      // A dated task notifies on its day (at its time, or 09:00); one with no
      // date has nothing to fire from. An existing task keeps its own setting.
      reminder: task?.reminder ?? ((dueDate ? "at" : "none") as ReminderOffset),
      repeat,
      subtasks: subtasks.length ? subtasks : undefined,
    };
    if (task) actions.updateTask(task.id, payload);
    else actions.addTask({ ...payload, order: undefined });
    void applyReminders();
    toast.show(task ? "המשימה עודכנה" : "המשימה נוספה", "✅");
    onClose();
  };

  if (task && mode === "view") {
    return (
      <TaskDetail task={task} onEdit={() => setMode("edit")} onClose={onClose} />
    );
  }

  return (
    <Sheet
      title={editing ? "עריכת משימה" : "משימה חדשה"}
      onClose={onClose}
      footer={
        <>
          {editing && (
            <ConfirmButton
              label="מחיקה"
              onConfirm={() => {
                actions.deleteTask(task.id);
                void applyReminders();
                toast.show("המשימה נמחקה", "🗑️");
                onClose();
              }}
              className="btn danger"
            />
          )}
          <button className="btn primary grow" onClick={save} disabled={!canSave}>
            {editing ? "שמירה" : "הוספה"}
          </button>
        </>
      }
    >
      <Field label="מה צריך לעשות?">
        <input
          className="input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="לדוגמה: לסיים את התרגיל בפיזיקה"
          onKeyDown={(e) => {
            if (e.key === "Enter" && canSave) save();
          }}
        />
      </Field>

      {/* The topic sits right under the title as coloured circles: it is the
          first thing you know about a task, and it files it into a list. */}
      <Field label="תחום">
        <AreaCircles areas={data.areas} value={areaId} onChange={setAreaId} />
      </Field>

      <Field label="עדיפות">
        <PriorityPicker value={priority} onChange={setPriority} />
      </Field>

      <Field label="מצב">
        <div className="row wrap" style={{ gap: 6 }}>
          {(Object.keys(STAGE_LABEL) as TaskStage[]).map((s) => (
            <button
              key={s}
              type="button"
              className={`chip ${stage === s ? "on" : ""}`}
              onClick={() => setStage(s)}
            >
              {STAGE_EMOJI[s]} {STAGE_LABEL[s]}
            </button>
          ))}
        </div>
      </Field>

      {/* "מתי" (daily / weekly) is gone: the date already says it. Picking
          השבוע — the coming Friday — is what makes a mission a weekly one. */}
      <DatePicker value={dueDate} onChange={setDueDate} label="תאריך" />

      {/* Info and notes fold away, closed by default: most tasks are a title,
          a topic and a date. A task that already has notes says so on the bar. */}
      <div className={`fold ${notesOpen ? "open" : ""}`}>
        <button
          type="button"
          className="fold-head"
          onClick={() => setNotesOpen((o) => !o)}
          aria-expanded={notesOpen}
        >
          <span className="grow">מידע והערות</span>
          {!notesOpen && notes.trim() && <span className="fold-hint">יש הערות</span>}
          <IconChevronDown size={18} className="fold-chev" />
        </button>
        {notesOpen && (
          <textarea
            className="textarea note-input"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="פרטים, קישורים, כל מה שעוזר…"
          />
        )}
      </div>

    </Sheet>
  );
}

/**
 * What a task actually is, at a glance: the title, a row of small tags for
 * whatever is set, and the comments if there are any. Nothing editable —
 * that is what the עריכה button is for.
 */
function TaskDetail({
  task,
  onEdit,
  onClose,
}: {
  task: Task;
  onEdit: () => void;
  onClose: () => void;
}) {
  const data = useData();
  const area = data.areas.find((a) => a.id === task.areaId);
  const goal = data.goals.find((g) => g.id === task.goalId);
  const subs = task.subtasks || [];
  const subsDone = subs.filter((s) => s.done).length;

  const tags: ReactNode[] = [];
  tags.push(
    <span className="prio-flag" key="prio">
      {PRIORITY_LABEL[task.priority]}
    </span>,
  );
  if (task.stage && !task.done) {
    tags.push(
      <span className="tag" key="stage">
        {STAGE_EMOJI[task.stage]} {STAGE_LABEL[task.stage]}
      </span>,
    );
  }
  tags.push(
    <span className="tag" key="scope">
      {task.scope === "week" ? "משימה שבועית" : "משימה יומית"}
    </span>,
  );
  if (task.dueDate) {
    const late = !task.done && isPast(task.dueDate);
    tags.push(
      <span
        className="tag"
        key="date"
        style={late ? { background: "rgba(251,113,133,.18)", color: "var(--bad)" } : undefined}
      >
        📅 {relativeDay(task.dueDate)}
      </span>,
    );
  }
  if (task.dueTime) {
    tags.push(
      <span className="tag tabular" key="time">
        🕘 {task.dueTime}
      </span>,
    );
  }
  if (area) {
    tags.push(
      <span className="tag" key="area" style={{ background: `${area.color}22`, color: area.color }}>
        {area.icon} {area.name}
      </span>,
    );
  }
  if (task.estMinutes) {
    tags.push(
      <span className="tag" key="est">
        ⏱️ {task.estMinutes} דק׳
      </span>,
    );
  }
  if (task.repeat !== "none") {
    tags.push(
      <span className="tag" key="rep">
        🔁 {REPEAT_LABEL[task.repeat]}
      </span>,
    );
  }
  if (task.reminder !== "none") {
    tags.push(
      <span className="tag" key="rem">
        🔔 {REMINDER_LABEL[task.reminder]}
      </span>,
    );
  }
  if (subs.length) {
    tags.push(
      <span className="tag" key="subs">
        ☑️ {subsDone}/{subs.length}
      </span>,
    );
  }
  if (goal) {
    tags.push(
      <span className="tag" key="goal">
        🎯 {goal.title}
      </span>,
    );
  }

  return (
    <Sheet
      title="משימה"
      onClose={onClose}
      footer={
        <>
          <button
            className="btn ghost"
            onClick={() => {
              actions.toggleTask(task.id);
              onClose();
            }}
          >
            {task.done ? "בטל סימון" : "סמן כבוצע"}
          </button>
          <button className="btn primary grow" onClick={onEdit}>
            עריכה
          </button>
        </>
      }
    >
      <div data-prio={task.priority}>
        <h2 style={{ fontSize: 20, lineHeight: 1.35 }}>{task.title}</h2>
        <div className="row wrap" style={{ gap: 6, marginTop: 12 }}>
          {tags}
        </div>
      </div>

      <TaskNotes task={task} />
    </Sheet>
  );
}

/**
 * The note is the part you actually come back to read, so it gets the room and
 * the type size — and it edits in place instead of sending you through the
 * whole form to fix one line.
 */
function TaskNotes({ task }: { task: Task }) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(task.notes ?? "");

  const save = () => {
    actions.updateTask(task.id, { notes: text.trim() || undefined });
    setEditing(false);
    toast.show("ההערות נשמרו", "📝");
  };

  if (editing) {
    return (
      <div className="note-block">
        <div className="row between">
          <span className="label">מידע והערות</span>
          <div className="row" style={{ gap: 8 }}>
            <button
              className="link-btn"
              onClick={() => {
                setText(task.notes ?? "");
                setEditing(false);
              }}
            >
              ביטול
            </button>
            <button className="link-btn" style={{ fontWeight: 800 }} onClick={save}>
              שמירה
            </button>
          </div>
        </div>
        <textarea
          className="textarea note-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="פרטים, קישורים, כל מה שעוזר…"
          autoFocus
        />
      </div>
    );
  }

  return (
    <div className="note-block">
      <div className="row between">
        <span className="label">מידע והערות</span>
        <button className="add-btn" onClick={() => setEditing(true)}>
          {task.notes ? "עריכה" : "+ הוספה"}
        </button>
      </div>
      {task.notes ? (
        <p className="note-text" onClick={() => setEditing(true)}>
          {task.notes}
        </p>
      ) : (
        <button className="note-empty" onClick={() => setEditing(true)}>
          אין עדיין הערות — לחיצה כאן כדי לכתוב
        </button>
      )}
    </div>
  );
}
