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
import type { Goal, Milestone } from "../lib/types";
import { relativeDay, toISO } from "../lib/util";
import { Sheet } from "./Sheet";
import { Check, Collapsible, ConfirmButton, Field, useToast } from "./ui";
import { IconGrip, IconPlus } from "./icons";

/**
 * אבני דרך — the steps of a goal, as an ordered list.
 *
 * The order IS the priority: number 1 is the next thing to do, and dragging a
 * step by its grip moves it up or down (the same gesture as מעקב). Any step can
 * become a regular mission linked to the goal; ticking either one ticks both.
 * Finished steps leave the list for a bar of their own.
 */
export function Milestones({ goal }: { goal: Goal }) {
  const toast = useToast();
  const [text, setText] = useState("");
  const [edit, setEdit] = useState<Milestone | null>(null);

  const open = goal.milestones.filter((m) => !m.done);
  const done = goal.milestones
    .filter((m) => m.done)
    .sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 90, tolerance: 10 } }),
  );

  const add = () => {
    const title = text.trim();
    if (!title) return;
    actions.addMilestone(goal.id, title);
    setText("");
  };

  const onDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const from = open.findIndex((m) => m.id === active.id);
    const to = open.findIndex((m) => m.id === over.id);
    if (from < 0 || to < 0) return;
    actions.reorderMilestones(
      goal.id,
      arrayMove(open, from, to).map((m) => m.id),
    );
  };

  return (
    <div className="stack" style={{ gap: 8, marginTop: 14 }}>
      {open.length > 0 && (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={open.map((m) => m.id)} strategy={verticalListSortingStrategy}>
            <div className="track-list">
              {open.map((m, i) => (
                <SortableMilestone
                  key={m.id}
                  goal={goal}
                  ms={m}
                  index={i}
                  onOpen={setEdit}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}

      {open.length === 0 && done.length > 0 && (
        <p className="tiny faint center">🎉 כל אבני הדרך הושלמו</p>
      )}

      <div className="quick-add">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="השלב הבא בדרך…"
          onKeyDown={(e) => {
            if (e.key === "Enter") add();
          }}
        />
        <button className="icon-btn" onClick={add} aria-label="הוספה">
          <IconPlus size={18} />
        </button>
      </div>

      {open.length > 1 && (
        <p className="tiny faint center" style={{ marginTop: -2 }}>
          ⠿ גרירה משנה את הסדר · ⚡ הופך את השלב למשימה · נגיעה בטקסט לעריכה
        </p>
      )}

      {done.length > 0 && (
        <Collapsible label="✓ אבני דרך שהושלמו" badge={done.length}>
          <div className="track-list">
            {done.map((m) => (
              <div className="track-item done ms-item" key={m.id}>
                <Check
                  on
                  onClick={() => {
                    actions.toggleMilestone(goal.id, m.id);
                    toast.show("חזר לרשימה", "↩️");
                  }}
                  label={m.title}
                />
                <button className="track-item-title" onClick={() => setEdit(m)}>
                  {m.title}
                </button>
                {m.doneAt && (
                  <span className="tiny faint" style={{ flex: "none" }}>
                    {relativeDay(toISO(new Date(m.doneAt)))}
                  </span>
                )}
              </div>
            ))}
          </div>
        </Collapsible>
      )}

      {edit && (
        <MilestoneSheet goal={goal} ms={edit} onClose={() => setEdit(null)} />
      )}
    </div>
  );
}

function SortableMilestone({
  goal,
  ms,
  index,
  onOpen,
}: {
  goal: Goal;
  ms: Milestone;
  index: number;
  onOpen: (m: Milestone) => void;
}) {
  const toast = useToast();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: ms.id });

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
      <div className="track-item topic ms-item">
        <button
          className="drag-handle"
          {...attributes}
          {...listeners}
          aria-label="גרירה לשינוי הסדר"
        >
          <IconGrip size={15} />
        </button>
        <span className="ms-num">{index + 1}</span>
        <Check
          on={false}
          onClick={() => {
            actions.toggleMilestone(goal.id, ms.id);
            toast.show("אבן דרך הושלמה", "🎯");
          }}
          label={ms.title}
        />
        <button className="track-item-title" onClick={() => onOpen(ms)}>
          {ms.title}
        </button>
        {ms.taskId ? (
          <span className="ms-task-tag" title="מחובר למשימה">
            ✅ משימה
          </span>
        ) : (
          <button
            className="ms-to-task"
            onClick={() => {
              actions.milestoneToTask(goal.id, ms.id);
              toast.show("נוספה משימה להיום, מחוברת למטרה", "⚡");
            }}
            aria-label="הפיכה למשימה"
            title="הפיכה למשימה"
          >
            ⚡
          </button>
        )}
      </div>
    </div>
  );
}

function MilestoneSheet({
  goal,
  ms,
  onClose,
}: {
  goal: Goal;
  ms: Milestone;
  onClose: () => void;
}) {
  const data = useData();
  const toast = useToast();
  const [title, setTitle] = useState(ms.title);
  // Read the live copy: the sheet may outlive a change made elsewhere.
  const live = goal.milestones.find((m) => m.id === ms.id) ?? ms;
  const task = live.taskId ? data.tasks.find((t) => t.id === live.taskId) : undefined;

  const save = () => {
    const t = title.trim();
    if (!t) return;
    if (t !== live.title) actions.updateMilestone(goal.id, live.id, { title: t });
    toast.show("עודכן", "🎯");
    onClose();
  };

  return (
    <Sheet
      title="אבן דרך"
      onClose={onClose}
      footer={
        <>
          <ConfirmButton
            label="מחיקה"
            className="btn danger"
            onConfirm={() => {
              actions.deleteMilestone(goal.id, live.id);
              toast.show("נמחקה", "🗑️");
              onClose();
            }}
          />
          <button className="btn primary grow" onClick={save} disabled={!title.trim()}>
            שמירה
          </button>
        </>
      }
    >
      <Field label="השלב">
        <input
          className="input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
          }}
        />
      </Field>

      {task ? (
        <p className="small muted">
          ✅ מחובר למשימה{task.done ? " (הושלמה)" : ""} — סימון של אחת מסמן גם את השנייה.
        </p>
      ) : (
        <button
          className="btn ghost block"
          onClick={() => {
            if (title.trim() && title.trim() !== live.title) {
              actions.updateMilestone(goal.id, live.id, { title: title.trim() });
            }
            actions.milestoneToTask(goal.id, live.id);
            toast.show("נוספה משימה להיום, מחוברת למטרה", "⚡");
            onClose();
          }}
        >
          ⚡ הפיכה למשימה רגילה
        </button>
      )}

      <button
        className="btn ghost block"
        onClick={() => {
          actions.toggleMilestone(goal.id, live.id);
          toast.show(live.done ? "חזר לרשימה" : "אבן דרך הושלמה", live.done ? "↩️" : "🎯");
          onClose();
        }}
      >
        {live.done ? "↩️ החזרה לרשימה" : "✓ סימון כהושלם"}
      </button>
    </Sheet>
  );
}
