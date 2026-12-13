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
import type { Area } from "../lib/types";
import { openTasksByArea, sortedAreas } from "../lib/selectors";
import { PALETTE } from "../lib/util";
import { Sheet } from "./Sheet";
import { ColorPicker, ConfirmButton, EmojiPicker, Field, SectionTitle, useToast } from "./ui";
import { IconGrip, IconPlus } from "./icons";

const AREA_EMOJIS = [
  "🏋️", "📚", "💼", "📈", "🎯", "🧘", "🥗", "💰", "❤️", "🎸",
  "🏠", "✈️", "👨‍👩‍👧", "🧠", "🎨", "⚽", "🙏", "🛠️", "🌱", "🚗",
];

/**
 * עריכת הרשימות — the mission lists, and nothing else.
 *
 * This used to be תחומי החיים: a grid of life areas, each with a screen, a plan
 * and a description. Once missions were filed into lists by topic, the lists
 * WERE the areas, and the per-area screens only duplicated them. What is left
 * is what a list needs: a name, an icon, a colour and a place in the order.
 */
export function ListsView() {
  const data = useData();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Area | null>(null);
  const areas = sortedAreas(data);
  const openTasks = openTasksByArea(data);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 90, tolerance: 10 } }),
  );

  const onDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const ids = areas.map((a) => a.id);
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    actions.reorderAreas(arrayMove(ids, from, to));
  };

  return (
    <div className="stack">
      <SectionTitle
        title="רשימות המשימות"
        count={areas.length}
        action={
          <button className="add-btn" onClick={() => setAdding(true)}>
            + רשימה
          </button>
        }
      />

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={areas.map((a) => a.id)} strategy={verticalListSortingStrategy}>
          <div className="stack" style={{ gap: 8 }}>
            {areas.map((a) => (
              <ListRow
                key={a.id}
                area={a}
                open={openTasks[a.id] || 0}
                onEdit={() => setEditing(a)}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>

      <p className="tiny faint center">
        ⠿ גרירה משנה את הסדר — כך הן מופיעות בבית ובתפריט.
      </p>

      <button className="fab" onClick={() => setAdding(true)} aria-label="רשימה חדשה">
        <IconPlus size={24} />
      </button>

      {(adding || editing) && (
        <AreaEditor
          area={editing || undefined}
          onClose={() => {
            setAdding(false);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function ListRow({ area, open, onEdit }: { area: Area; open: number; onEdit: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: area.id });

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
      <div className="row-item list-row" style={{ ["--area" as string]: area.color }}>
        <button className="drag-handle" {...attributes} {...listeners} aria-label="גרירה">
          <IconGrip size={15} />
        </button>
        <span className="list-row-ico">{area.icon}</span>
        <button className="list-row-main" onClick={() => navigate(`/missions/${area.id}`)}>
          <span className="row-title">{area.name}</span>
          <span className="tiny faint">
            {open ? `${open} משימות פתוחות` : "אין משימות פתוחות"}
          </span>
        </button>
        <button className="add-btn" onClick={onEdit}>
          עריכה
        </button>
      </div>
    </div>
  );
}

export function AreaEditor({ area, onClose }: { area?: Area; onClose: () => void }) {
  const toast = useToast();
  const [name, setName] = useState(area?.name ?? "");
  const [icon, setIcon] = useState(area?.icon ?? "🎯");
  const [color, setColor] = useState(area?.color ?? PALETTE[0]);

  const canSave = name.trim().length > 0;

  const save = () => {
    if (!canSave) return;
    const payload = { name: name.trim(), icon, color };
    if (area) actions.updateArea(area.id, payload);
    else actions.addArea({ ...payload, kind: "custom" });
    toast.show(area ? "הרשימה עודכנה" : "נוספה רשימה", icon);
    onClose();
  };

  return (
    <Sheet
      title={area ? "עריכת רשימה" : "רשימה חדשה"}
      onClose={onClose}
      footer={
        <>
          {area && (
            <ConfirmButton
              label="מחיקה"
              confirmLabel="בטוח? המשימות יעברו ל׳ללא תחום׳"
              onConfirm={() => {
                actions.deleteArea(area.id);
                toast.show("הרשימה נמחקה", "🗑️");
                onClose();
              }}
              className="btn danger"
            />
          )}
          <button className="btn primary grow" onClick={save} disabled={!canSave}>
            {area ? "שמירה" : "הוספה"}
          </button>
        </>
      }
    >
      <Field label="שם הרשימה">
        <input
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="לדוגמה: בריאות"
        />
      </Field>

      <Field label="אייקון">
        <EmojiPicker value={icon} onChange={setIcon} options={AREA_EMOJIS} />
      </Field>

      <Field label="צבע">
        <ColorPicker value={color} onChange={setColor} colors={PALETTE} />
      </Field>
    </Sheet>
  );
}
