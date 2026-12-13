import { useState } from "react";
import {
  DndContext,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { actions, getState, useData } from "../lib/store";
import type { AppData, Habit } from "../lib/types";
import { activeHabits, habitDone, habitTickMessage, habitValue } from "../lib/selectors";
import { todayISO } from "../lib/util";
import { StepBar, useToast } from "./ui";

/** How many fit on the home screen before the rest go behind "+N". */
const TOP_N = 4;

/**
 * Home-screen habits: today's habits in your own order, the first few shown.
 *
 * There used to be one grid per tier here, which meant a day with no בסיסי
 * habits showed nothing — and three labelled rows when it did. It is one flat
 * grid now: drag to decide what greets you in the morning, tap to tick.
 */
export function HabitRows({
  habits,
  compact,
}: {
  habits: Habit[];
  /** Smaller tiles — used on the הרגלים screen, above the week grid. */
  compact?: boolean;
}) {
  const data = useData();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const today = todayISO();

  const limit = compact ? habits.length : TOP_N;
  const shown = open ? habits : habits.slice(0, limit);
  const hidden = habits.length - shown.length;

  // Touch drag only after a long press, so a normal swipe scrolls the page and
  // a normal tap ticks the habit. PointerSensor would swallow both.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 260, tolerance: 6 } }),
  );

  /**
   * The visible tiles are a slice of today's habits, which are themselves a
   * slice of all of them — so the new order is spliced back into the full list
   * at the slots the visible ones occupied. Anything hidden keeps its place.
   */
  const onDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const vis = shown.map((h) => h.id);
    const from = vis.indexOf(String(active.id));
    const to = vis.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    const moved = arrayMove(vis, from, to);
    const full = activeHabits(data).map((h) => h.id);
    const slots: number[] = [];
    full.forEach((id, i) => {
      if (vis.includes(id)) slots.push(i);
    });
    const next = [...full];
    slots.forEach((slot, k) => {
      next[slot] = moved[k];
    });
    actions.reorderHabits(next);
  };

  /** Every path that changes a habit reports whatever it earned, if anything. */
  const celebrate = (before: AppData, h: Habit) => {
    const hit = habitTickMessage(before, getState().data, h);
    if (hit) toast.show(hit.msg, hit.emoji);
  };

  const setCount = (h: Habit, next: number) => {
    const before = getState().data;
    actions.setHabitCount(h.id, today, next);
    celebrate(before, h);
  };

  const toggle = (h: Habit) => {
    const before = getState().data;
    actions.setHabitDone(h.id, today, !habitDone(before, h, today));
    celebrate(before, h);
  };

  /**
   * Tap on a counted habit: one step up. A full one stays full — it used to
   * wrap back to zero, so the tap after the last glass of water quietly wiped
   * the whole day. Correcting a count is a drag on the bar, which is reversible
   * and visible.
   */
  const bump = (h: Habit) => {
    const before = getState().data;
    const current = before.habitLogs[h.id]?.[today] || 0;
    if (current >= (h.target ?? 1)) return;
    actions.logHabit(h.id, today, 1);
    celebrate(before, h);
  };

  return (
    <div className="stack" style={{ gap: 8 }}>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={shown.map((h) => h.id)} strategy={rectSortingStrategy}>
          <div className={`tier-grid ${compact ? "compact" : ""}`}>
            {shown.map((h) => (
              <HabitTile
                key={h.id}
                habit={h}
                compact={compact}
                progress={data.habitLogs[h.id]?.[today] || 0}
                onSet={(v) => setCount(h, v)}
                onToggle={() => toggle(h)}
                onBump={() => bump(h)}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>

      {(hidden > 0 || open) && (
        <button
          className="link-btn"
          style={{ alignSelf: "center", minHeight: 0, padding: "2px 8px" }}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? "פחות" : `עוד ${hidden} להיום`}
        </button>
      )}
    </div>
  );
}

/**
 * A habit name is anything from "מים" to "שעה בלי מסכים לפני השינה", and one
 * fixed size made the short ones look lost and the long ones clip. Scale the
 * type to the length so every tile is filled about the same amount.
 */
function nameSize(title: string, compact?: boolean): number {
  const n = title.length;
  const base = compact
    ? n <= 5
      ? 15
      : n <= 9
        ? 13
        : n <= 14
          ? 11.5
          : n <= 20
            ? 10.5
            : 9.5
    : n <= 5
      ? 16
      : n <= 9
        ? 14
        : n <= 14
          ? 12.5
          : n <= 20
            ? 11.5
            : 10.5;
  return base;
}

function HabitTile({
  habit,
  progress,
  compact,
  onSet,
  onToggle,
  onBump,
}: {
  habit: Habit;
  progress: number;
  compact?: boolean;
  onSet: (v: number) => void;
  onToggle: () => void;
  onBump: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: habit.id });
  const target = habit.target ?? 1;
  const isDone = progress >= target;
  const act = () => (habit.target ? onBump() : onToggle());

  return (
    <div
      ref={setNodeRef}
      className={`habit-tile ${isDone ? "done" : ""} ${compact ? "sm" : ""}`}
      style={{
        ["--area" as string]: habit.color,
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.85 : 1,
        zIndex: isDragging ? 5 : undefined,
      }}
      {...attributes}
      {...listeners}
      role="button"
      aria-pressed={isDone}
      aria-label={habit.title}
      onClick={act}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          act();
        }
      }}
    >
      {isDone && <span className="habit-done-mark">✓</span>}
      <span className="habit-emoji">{habit.icon}</span>
      <span className="habit-name" style={{ fontSize: nameSize(habit.title, compact) }}>
        {habit.title}
      </span>
      {habit.target ? (
        <div className="habit-meter" onClick={(e) => e.stopPropagation()}>
          <StepBar
            value={progress}
            max={target}
            color={habit.color}
            onChange={onSet}
            compact
            label={habit.title}
          />
          <span className="tiny faint tabular">
            {progress}/{habit.target}
          </span>
        </div>
      ) : compact ? null : (
        <span className="tiny faint">{isDone ? "בוצע" : `+${habitValue(habit)} נק׳`}</span>
      )}
    </div>
  );
}
