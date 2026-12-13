import type { ReactNode } from "react";
import type { Area, Meeting, Task } from "../lib/types";
import { actions } from "../lib/store";
import { areaVars, isPast, relativeDay } from "../lib/util";
import { Check } from "./ui";
import { IconClock, IconPin, IconRefresh } from "./icons";

export function TaskRow({
  task,
  area,
  onOpen,
  showDate,
  handle,
}: {
  task: Task;
  area?: Area;
  onOpen: (t: Task) => void;
  showDate?: boolean;
  /** Drag grip, rendered inside the card so it stays aligned with the edge. */
  handle?: ReactNode;
}) {
  const overdue = !task.done && isPast(task.dueDate);
  const subs = task.subtasks || [];
  const subsDone = subs.filter((s) => s.done).length;
  // The same card as an event in לו״ז: tinted by its topic, a topic bar, and
  // the topic's emoji on the far (left) side next to a small priority dot.
  return (
    <div
      className={`ev-card task-card ${task.done ? "done" : ""} ${overdue ? "overdue" : ""}`}
      data-prio={task.priority}
      style={areaVars(area)}
    >
      {handle}
      <Check
        on={task.done}
        onClick={() => actions.toggleTask(task.id)}
        label={task.done ? "בטל סימון" : "סמן כבוצע"}
      />
      <button className="ev-main task-main" onClick={() => onOpen(task)}>
        <span className="ev-title">{task.title}</span>
        {(area ||
          task.dueTime ||
          (showDate && task.dueDate) ||
          task.repeat !== "none" ||
          subs.length > 0 ||
          (task.scope === "week" && !task.dueDate)) && (
          <span className="ev-meta">
            {area && <span className="ev-topic">{area.name}</span>}
            {task.dueTime && (
              <span className="row" style={{ gap: 3 }}>
                <IconClock size={12} />
                <span className="tabular">{task.dueTime}</span>
              </span>
            )}
            {showDate && task.dueDate && (
              <span style={overdue ? { color: "var(--bad)" } : undefined}>
                {relativeDay(task.dueDate)}
              </span>
            )}
            {task.repeat !== "none" && <IconRefresh size={12} />}
            {subs.length > 0 && (
              <span>
                {subsDone}/{subs.length} תתי־משימות
              </span>
            )}
            {task.scope === "week" && !task.dueDate && <span>השבוע</span>}
          </span>
        )}
      </button>
      {area && (
        <span className="task-side">
          <span className="task-emoji" aria-hidden="true">
            {area.icon}
          </span>
        </span>
      )}
    </div>
  );
}

export function MeetingRow({
  meeting,
  area,
  onOpen,
  showDate,
}: {
  meeting: Meeting;
  area?: Area;
  onOpen: (m: Meeting) => void;
  showDate?: boolean;
}) {
  // The card wears its topic: tinted background, a bar and the start time in
  // the topic's colour — a week reads by colour before it reads by text.
  return (
    <button className="ev-card" onClick={() => onOpen(meeting)} style={areaVars(area)}>
      <span className="ev-time">
        <b>{meeting.startTime}</b>
        {meeting.endTime && <span>{meeting.endTime}</span>}
      </span>
      <span className="ev-bar" aria-hidden="true" />
      <span className="ev-main">
        <span className="ev-title">{meeting.title}</span>
        <span className="ev-meta">
          {area && <span>{area.name}</span>}
          {showDate && <span>{relativeDay(meeting.date)}</span>}
          {meeting.location && (
            <span className="row" style={{ gap: 3 }}>
              <IconPin size={12} />
              {meeting.location}
            </span>
          )}
          {!area && !meeting.location && !showDate && (
            <span>{meeting.kind === "meeting" ? "פגישה" : "אירוע"}</span>
          )}
        </span>
      </span>
      {area && (
        <span className="task-side">
          <span className="task-emoji" aria-hidden="true">
            {area.icon}
          </span>
        </span>
      )}
    </button>
  );
}
