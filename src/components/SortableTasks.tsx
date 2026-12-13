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
import type { Area, Task } from "../lib/types";
import { actions } from "../lib/store";
import { TaskRow } from "./rows";
import { IconGrip } from "./icons";

/**
 * A task list with a drag handle per row — drag to prioritize. The new order
 * is persisted via Task.order, which sortTasks respects before priority.
 */
export function SortableTasks({
  tasks,
  areas,
  onOpen,
  showDate,
}: {
  tasks: Task[];
  areas: Area[];
  onOpen: (t: Task) => void;
  showDate?: boolean;
}) {
  // MouseSensor + TouchSensor (not PointerSensor): with pointer events a touch
  // scroll that starts on a row gets captured as a drag and the page stops
  // scrolling. Only the grip listens, and the grip is touch-action:none, so a
  // short delay is enough — a long press here would just feel unresponsive.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 90, tolerance: 10 } }),
  );
  const ids = tasks.map((t) => t.id);

  const onDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const oldIndex = ids.indexOf(String(active.id));
    const newIndex = ids.indexOf(String(over.id));
    if (oldIndex < 0 || newIndex < 0) return;
    actions.reorderTasks(arrayMove(ids, oldIndex, newIndex));
  };

  if (tasks.length < 2) {
    // No point dragging a single row — skip the handles entirely.
    return (
      <div className="stack" style={{ gap: 8 }}>
        {tasks.map((t) => (
          <TaskRow
            key={t.id}
            task={t}
            area={areas.find((a) => a.id === t.areaId)}
            onOpen={onOpen}
            showDate={showDate}
          />
        ))}
      </div>
    );
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <div className="stack" style={{ gap: 8 }}>
          {tasks.map((t) => (
            <SortableRow
              key={t.id}
              task={t}
              area={areas.find((a) => a.id === t.areaId)}
              onOpen={onOpen}
              showDate={showDate}
            />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
}

function SortableRow({
  task,
  area,
  onOpen,
  showDate,
}: {
  task: Task;
  area?: Area;
  onOpen: (t: Task) => void;
  showDate?: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: task.id });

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
      <TaskRow
        task={task}
        area={area}
        onOpen={onOpen}
        showDate={showDate}
        handle={
          <button
            className="drag-handle"
            {...attributes}
            {...listeners}
            aria-label="גרירה לשינוי סדר"
          >
            <IconGrip size={15} />
          </button>
        }
      />
    </div>
  );
}
