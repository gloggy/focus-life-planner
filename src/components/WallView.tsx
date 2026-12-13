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
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { actions, useData } from "../lib/store";
import { navigate } from "../lib/router";
import { useSticky } from "../lib/sticky";
import type { Area, Goal, GoalHorizon } from "../lib/types";
import { goalProgress, goalsByHorizon } from "../lib/selectors";
import { PRIORITY_COLOR, areaVars, daysUntil, fromISO } from "../lib/util";
import { Empty } from "./ui";
import { AspirationEditor } from "./AspirationsView";
import { DoneGoalsSheet } from "./DoneSheets";
import { IconGrip, IconPlus, IconStar } from "./icons";
import "./goals-wall.css";

/**
 * מטרות — two separate places (option ב׳, version 2 on the design canvas):
 *
 *  • מטרות (violet): the goal in focus on top — the first one in your order —
 *    with its next steps to tick, and the rest below as rows in their topic's
 *    colour, priority on the right edge, a ring for the progress.
 *  • שאיפות (gold): where it is all going — the same screen, one level up:
 *    the main שאיפה on top with its steps, the rest as rows; gold where a
 *    שאיפה has no topic of its own.
 */

/** A שאיפה without a topic still gets the gold of its tab. */
const VISION_GOLD = "#e8c46a";

function goalVars(goal: Goal, area?: Area) {
  return {
    ["--prio" as string]: PRIORITY_COLOR[goal.priority],
    ...areaVars(area),
    ...(!area && goal.horizon === "long" ? { ["--area" as string]: VISION_GOLD } : {}),
  };
}

function deadlineText(goal: Goal): string | null {
  if (!goal.targetDate || goal.status !== "active") return null;
  const left = daysUntil(goal.targetDate);
  if (left < 0) return `עבר ב־${Math.abs(left)} ימים`;
  if (left === 0) return "היעד היום";
  if (left <= 60) return `עוד ${left} יום`;
  const d = fromISO(goal.targetDate);
  return `עד ${d.getMonth() + 1}/${String(d.getFullYear()).slice(2)}`;
}

/** What goes inside a ring: the number for numeric goals, else the percentage. */
function progressLabel(goal: Goal, progress: number): string {
  if (goal.metric === "number" && goal.target) return `${goal.current ?? 0}/${goal.target}`;
  return `${Math.round(progress * 100)}%`;
}

function Ring({ value, size, stroke, label }: { value: number; size: number; stroke: number; label: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <span className="gw-ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="gw-ring-bg" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} />
        {value > 0 && <circle
          className="gw-ring-fill"
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={stroke}
          strokeDasharray={`${(c * Math.min(1, value)).toFixed(1)} ${c.toFixed(1)}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />}
      </svg>
      <span className="gw-ring-label">{label}</span>
    </span>
  );
}

export function WallView() {
  const data = useData();
  const [addGoal, setAddGoal] = useState<GoalHorizon | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [horizon, setHorizon] = useSticky<GoalHorizon>("wall.horizon", "short");

  const shortAll = goalsByHorizon(data, "short");
  const longAll = goalsByHorizon(data, "long");
  const shortOpen = shortAll.filter((g) => g.status !== "done");
  const longOpen = longAll.filter((g) => g.status !== "done");
  const isShort = horizon === "short";
  const achieved = (isShort ? shortAll : longAll).length - (isShort ? shortOpen : longOpen).length;

  return (
    <div className="stack gw">
      <div className="gw-tabs" role="tablist">
        <button
          className={`gw-tab goals ${isShort ? "on" : ""}`}
          onClick={() => setHorizon("short")}
          role="tab"
          aria-selected={isShort}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <circle cx="12" cy="12" r="5" />
            <circle cx="12" cy="12" r="1.5" />
          </svg>
          מטרות · {shortOpen.length}
        </button>
        <button
          className={`gw-tab vision ${!isShort ? "on" : ""}`}
          onClick={() => setHorizon("long")}
          role="tab"
          aria-selected={!isShort}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m3 20 6-11 4 6 3-4 5 9z" />
            <circle cx="17" cy="5" r="2" />
          </svg>
          שאיפות · {longOpen.length}
        </button>
      </div>

      <div className="gw-sub">
        <span>
          {isShort
            ? "מה אני משיג בחודשים הקרובים — צעד אחר צעד"
            : "לאן אני הולך בשנים הקרובות — צעד אחר צעד"}
        </span>
        {achieved > 0 && (
          <button className="link-btn" onClick={() => setShowDone(true)}>
            🏆 {achieved}
          </button>
        )}
      </div>

      {isShort ? (
        shortOpen.length ? (
          <GoalsTab goals={shortOpen} />
        ) : (
          <Empty
            emoji="🎯"
            title="אין מטרות פעילות"
            text="מטרה אחת ברורה עדיפה על עשר מעורפלות. מתחילים ממשהו שרוצים להשיג בחודשים הקרובים."
            action={
              <button className="btn primary" onClick={() => setAddGoal("short")}>
                המטרה הראשונה שלי
              </button>
            }
          />
        )
      ) : longOpen.length ? (
        <GoalsTab goals={longOpen} />
      ) : (
        <Empty
          emoji="🌄"
          title="אין שאיפות"
          text="לאן כל זה הולך? שאיפה היא מה שרוצים להיות בעוד כמה שנים — והמטרות הן הדרך אליה."
          action={
            <button className="btn primary" onClick={() => setAddGoal("long")}>
              השאיפה הראשונה שלי
            </button>
          }
        />
      )}

      <button
        className={`fab ${isShort ? "" : "gw-fab-vision"}`}
        onClick={() => setAddGoal(horizon)}
        aria-label={isShort ? "מטרה חדשה" : "שאיפה חדשה"}
      >
        <IconPlus size={24} />
      </button>

      {showDone && <DoneGoalsSheet horizon={horizon} onClose={() => setShowDone(false)} />}
      {addGoal && <AspirationEditor horizon={addGoal} onClose={() => setAddGoal(null)} />}
    </div>
  );
}

// ---- מטרות / שאיפות ----------------------------------------------------------------

function GoalsTab({ goals }: { goals: Goal[] }) {
  const data = useData();
  const [focus, ...rest] = goals;
  const vision = focus.horizon === "long";
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 90, tolerance: 10 } }),
  );
  const ids = rest.map((g) => g.id);

  const onDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    actions.reorderGoals([focus.id, ...arrayMove(ids, from, to)]);
  };

  /** The focus is simply the first goal in your order. */
  const toFocus = (id: string) =>
    actions.reorderGoals([id, ...goals.map((g) => g.id).filter((x) => x !== id)]);

  return (
    <>
      <FocusCard goal={focus} area={data.areas.find((a) => a.id === focus.areaId)} />

      {rest.length > 0 && (
        <>
          <div className="gw-sec">{vision ? "עוד שאיפות" : "עוד מטרות"}</div>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={ids} strategy={verticalListSortingStrategy}>
              <div className="stack" style={{ gap: 10 }}>
                {rest.map((g) => (
                  <GoalRow
                    key={g.id}
                    goal={g}
                    area={data.areas.find((a) => a.id === g.areaId)}
                    draggable={rest.length > 1}
                    onFocus={() => toFocus(g.id)}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
          <p className="tiny faint center" style={{ margin: 0 }}>
            ⭐ {vision ? "הופך לשאיפה המרכזית" : "מעביר מטרה לפוקוס"} · ⠿ גרירה משנה את הסדר
          </p>
        </>
      )}
    </>
  );
}

function FocusCard({ goal, area }: { goal: Goal; area?: Area }) {
  const progress = goalProgress(goal);
  const open = goal.milestones.filter((m) => !m.done);
  const lastDone = [...goal.milestones].filter((m) => m.done).pop();
  const steps = [...(lastDone ? [lastDone] : []), ...open].slice(0, 3);
  const when = deadlineText(goal);

  return (
    <div className="gw-focus" style={goalVars(goal, area)}>
      <div className="gw-focus-top">
        <span className="gw-focus-tag">{goal.horizon === "long" ? "השאיפה המרכזית" : "בפוקוס"}</span>
        <span className="gw-focus-meta">
          {area ? `${area.icon} ${area.name}` : "כללי"}
          {when ? ` · ${when}` : ""}
        </span>
      </div>
      <button className="gw-focus-main" onClick={() => navigate(`/aspiration/${goal.id}`)}>
        <Ring value={progress} size={84} stroke={9} label={progressLabel(goal, progress)} />
        <span className="gw-focus-text">
          <b>{goal.title}</b>
          {goal.why && <i>„{goal.why}”</i>}
        </span>
      </button>

      {goal.metric === "milestones" && steps.length > 0 && (
        <div className="gw-steps">
          {steps.map((m) => (
            <button
              key={m.id}
              className={`gw-step ${m.done ? "done" : ""}`}
              onClick={() => actions.toggleMilestone(goal.id, m.id)}
              aria-pressed={m.done}
            >
              <span className="gw-step-box" aria-hidden="true">
                {m.done && (
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m5 13 4 4L19 7" />
                  </svg>
                )}
              </span>
              <span className="gw-step-text">{m.title}</span>
            </button>
          ))}
        </div>
      )}
      {goal.metric === "milestones" && !goal.milestones.length && (
        <button className="link-btn" onClick={() => navigate(`/aspiration/${goal.id}`)}>
          + להוסיף את הצעד הראשון
        </button>
      )}
    </div>
  );
}

function GoalRow({
  goal,
  area,
  draggable,
  onFocus,
}: {
  goal: Goal;
  area?: Area;
  draggable: boolean;
  onFocus: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: goal.id, disabled: !draggable });
  const progress = goalProgress(goal);
  const when = deadlineText(goal);

  return (
    <div
      ref={setNodeRef}
      className={isDragging ? "sortable-row dragging" : "sortable-row"}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        position: "relative",
        zIndex: isDragging ? 5 : undefined,
      }}
    >
      <div className="gw-row" style={goalVars(goal, area)}>
        {draggable && (
          <button className="drag-handle" {...attributes} {...listeners} aria-label="גרירה לשינוי סדר">
            <IconGrip size={15} />
          </button>
        )}
        <button className="gw-row-main" onClick={() => navigate(`/aspiration/${goal.id}`)}>
          <Ring value={progress} size={44} stroke={5} label={progressLabel(goal, progress)} />
          <span className="gw-row-text">
            <b>{goal.title}</b>
            <span>
              {area ? area.name : "כללי"}
              {when ? ` · ${when}` : ""}
            </span>
          </span>
        </button>
        <button className="gw-row-star" onClick={onFocus} aria-label="העברה לפוקוס" title="העברה לפוקוס">
          <IconStar size={16} />
        </button>
        {area && (
          <span className="gw-row-emoji" aria-hidden="true">
            {area.icon}
          </span>
        )}
      </div>
    </div>
  );
}
