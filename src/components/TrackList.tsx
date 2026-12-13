import { useState } from "react";
import {
  DndContext,
  MouseSensor,
  TouchSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { actions, useData } from "../lib/store";
import type { Priority, TrackItem } from "../lib/types";
import { PRIORITY_COLOR, PRIORITY_LABEL } from "../lib/util";
import { Sheet } from "./Sheet";
import { DoneTrackSheet } from "./DoneSheets";
import { Check, ConfirmButton, Field, useToast } from "./ui";
import { AreaCircles, AreaPicker, PriorityPicker } from "./pickers";
import { IconCheck, IconChevronDown, IconGrip, IconPlus } from "./icons";
import { useSticky } from "../lib/sticky";

const BANDS: Priority[] = [3, 2, 1];

/** Newest ordering rule: manual position first, then age. */
function sortBand(a: TrackItem, b: TrackItem) {
  return (a.order ?? 1e9) - (b.order ?? 1e9) || a.createdAt - b.createdAt;
}

/**
 * מעקב — the running list of things being kept an eye on.
 *
 * The priority is not a dropdown here: the list is three bands, and moving an
 * item between them IS setting its priority — the same grip-and-drag as the
 * missions, so there is one gesture to learn instead of two.
 */
export function TrackList() {
  const data = useData();
  const toast = useToast();
  const [editItem, setEditItem] = useState<TrackItem | null>(null);
  const [text, setText] = useState("");
  const [priority, setPriority] = useState<Priority>(2);
  const [areaId, setAreaId] = useState<string | undefined>(undefined);
  const [showDone, setShowDone] = useState(false);
  // The add row stays folded into one dashed button until it is wanted.
  const [adding, setAdding] = useState(false);

  const open = data.trackItems.filter((t) => !t.done);
  const done = data.trackItems
    .filter((t) => t.done)
    .sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));
  const bands = BANDS.map((p) => ({
    priority: p,
    items: open.filter((t) => t.priority === p).sort(sortBand),
  }));

  // MouseSensor + TouchSensor, never PointerSensor: a touch scroll that starts
  // on a row would otherwise be captured as a drag.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 90, tolerance: 10 } }),
  );

  const add = () => {
    const title = text.trim();
    if (!title) return;
    actions.addTrackItem({ title, priority, areaId });
    setText("");
    setAdding(false);
    toast.show("נוסף למעקב", "📌");
  };

  const onDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over) return;
    const item = open.find((t) => t.id === String(active.id));
    if (!item) return;

    const overId = String(over.id);
    const overItem = open.find((t) => t.id === overId);
    // Dropped on a row → that row's band; dropped on the band itself → its end.
    const target: Priority = overId.startsWith("band-")
      ? (Number(overId.slice(5)) as Priority)
      : overItem
        ? overItem.priority
        : item.priority;

    const before = open.filter((t) => t.priority === target).sort(sortBand);
    const list = before.filter((t) => t.id !== item.id);
    const at =
      overItem && overItem.id !== item.id
        ? list.findIndex((t) => t.id === overItem.id)
        : list.length;
    list.splice(at < 0 ? list.length : at, 0, item);

    const ids = list.map((t) => t.id);
    const unchanged =
      target === item.priority &&
      ids.length === before.length &&
      ids.every((id, i) => id === before[i].id);
    if (unchanged) return;

    actions.moveTrackItem(item.id, target, ids);
    if (target !== item.priority) {
      toast.show(`הועבר ל${PRIORITY_LABEL[target]}`, "📌");
    }
  };

  return (
    <>
      <div className="track-head">
        <div className="track-head-text">
          <h2 className="track-head-title">📌 במעקב</h2>
          <span className="track-head-sub">
            {open.length
              ? open.length === 1
                ? "דבר אחד פתוח"
                : `${open.length} דברים פתוחים`
              : "אין כרגע מה לעקוב"}
          </span>
        </div>
        {done.length > 0 && (
          <button
            className="done-pill"
            onClick={() => setShowDone(true)}
            aria-label={`פריטים שטופלו: ${done.length}`}
          >
            <span className="done-pill-ico">
              <IconCheck size={12} />
            </span>
            שטופלו
            <span className="done-pill-count">{done.length}</span>
          </button>
        )}
      </div>

      {!adding ? (
        <button className="track-add-btn" onClick={() => setAdding(true)}>
          <span className="track-add-plus">
            <IconPlus size={16} />
          </span>
          משהו חדש לעקוב אחריו
        </button>
      ) : (
        <div className="track-add-open">
          <div className="quick-add">
            <input
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="משהו לעקוב אחריו…"
              onKeyDown={(e) => {
                if (e.key === "Enter") add();
                if (e.key === "Escape") setAdding(false);
              }}
            />
            <button className="icon-btn" onClick={add} aria-label="הוספה למעקב">
              <IconPlus size={19} />
            </button>
          </div>

          {/* Topic and priority before it is added — two taps, same as the
              mission quick-add at the top of the screen. */}
          <AreaCircles areas={data.areas} value={areaId} onChange={setAreaId} />

          <div className="row" style={{ gap: 6 }}>
            {BANDS.map((p) => (
              <button
                key={p}
                className={`chip grow ${priority === p ? "on" : ""}`}
                style={
                  priority === p
                    ? {
                        justifyContent: "center",
                        background: `${PRIORITY_COLOR[p]}22`,
                        borderColor: PRIORITY_COLOR[p],
                        color: "var(--text)",
                      }
                    : { justifyContent: "center" }
                }
                onClick={() => setPriority(p)}
                aria-pressed={priority === p}
              >
                <span className="dot" style={{ background: PRIORITY_COLOR[p] }} />
                {PRIORITY_LABEL[p]}
              </button>
            ))}
          </div>

          <button
            className="track-add-cancel"
            onClick={() => {
              setAdding(false);
              setText("");
            }}
          >
            ביטול
          </button>
        </div>
      )}

      {open.length > 0 && (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragEnd={onDragEnd}
        >
          <div className="track-bands">
            {bands.map((b) => (
              <Band
                key={b.priority}
                priority={b.priority}
                items={b.items}
                onOpen={setEditItem}
              />
            ))}
          </div>
        </DndContext>
      )}

      {open.length > 1 && (
        <p className="tiny faint center" style={{ marginTop: -2 }}>
          ⠿ גרירת פריט לקבוצה אחרת משנה את העדיפות שלו
        </p>
      )}

      {showDone && <DoneTrackSheet onClose={() => setShowDone(false)} />}

      {editItem && <TrackEditor item={editItem} onClose={() => setEditItem(null)} />}
    </>
  );
}

/** One priority band — and a drop target even when it is empty. */
function Band({
  priority,
  items,
  onOpen,
}: {
  priority: Priority;
  items: TrackItem[];
  onOpen: (t: TrackItem) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `band-${priority}` });
  const [openBand, setOpenBand] = useSticky(`track.band.${priority}.open`, true);
  const showItems = openBand && items.length > 0;

  return (
    <div
      ref={setNodeRef}
      className={`track-band ${isOver ? "over" : ""} ${items.length ? "" : "empty"} ${
        showItems ? "" : "folded"
      }`}
      style={{ ["--prio" as string]: PRIORITY_COLOR[priority] }}
    >
      <button
        className="track-band-head"
        onClick={() => setOpenBand((v) => !v)}
        aria-expanded={openBand}
        disabled={!items.length}
      >
        <span className="track-band-bar" />
        <span className="track-band-label">{PRIORITY_LABEL[priority]}</span>
        <span className="track-band-count">{items.length}</span>
        <span className="track-band-rule" aria-hidden />
        {items.length > 0 && (
          <span className={`track-band-chev ${openBand ? "" : "closed"}`}>
            <IconChevronDown size={16} />
          </span>
        )}
      </button>
      {/* A folded or empty band is just its header — still a drop target. */}
      {showItems && (
        <SortableContext items={items.map((t) => t.id)} strategy={verticalListSortingStrategy}>
          <div className="track-list">
            {items.map((t) => (
              <SortableTrackRow key={t.id} item={t} onOpen={onOpen} />
            ))}
          </div>
        </SortableContext>
      )}
    </div>
  );
}

function SortableTrackRow({
  item,
  onOpen,
}: {
  item: TrackItem;
  onOpen: (t: TrackItem) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: item.id });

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
      <TrackRow
        item={item}
        onOpen={onOpen}
        handle={
          <button
            className="drag-handle"
            {...attributes}
            {...listeners}
            aria-label="גרירה לשינוי עדיפות"
          >
            <IconGrip size={15} />
          </button>
        }
      />
    </div>
  );
}

/** One follow-up: tick it off on the side, tap the text to change it. */
export function TrackRow({
  item,
  onOpen,
  handle,
}: {
  item: TrackItem;
  onOpen: (t: TrackItem) => void;
  handle?: React.ReactNode;
}) {
  const data = useData();
  const area = data.areas.find((a) => a.id === item.areaId);
  // A small card framed in its topic's colour. The priority is the band it
  // sits in; the colour is its topic, the same colour it has everywhere else.
  return (
    <div
      className={`track-item ${item.done ? "done" : ""} ${area ? "topic" : ""}`}
      style={{ ["--area" as string]: area?.color ?? "var(--area-none)" }}
    >
      {handle}
      <Check
        on={item.done}
        onClick={() => actions.toggleTrackItem(item.id)}
        label={item.title}
      />
      <button className="track-item-title" onClick={() => onOpen(item)}>
        {item.title}
      </button>
      {area && (
        <span className="track-item-tag" title={area.name}>
          <span aria-hidden>{area.icon}</span>
          {area.name}
        </span>
      )}
    </div>
  );
}

function TrackEditor({ item, onClose }: { item: TrackItem; onClose: () => void }) {
  const data = useData();
  const toast = useToast();
  const [title, setTitle] = useState(item.title);
  const [priority, setPriority] = useState<Priority>(item.priority);
  const [areaId, setAreaId] = useState<string | undefined>(item.areaId);

  return (
    <Sheet
      title="פריט במעקב"
      onClose={onClose}
      footer={
        <>
          <ConfirmButton
            label="מחיקה"
            onConfirm={() => {
              actions.deleteTrackItem(item.id);
              toast.show("נמחק", "🗑️");
              onClose();
            }}
            className="btn danger"
          />
          <button
            className="btn primary grow"
            onClick={() => {
              if (!title.trim()) return;
              actions.updateTrackItem(item.id, {
                title: title.trim(),
                priority,
                areaId,
              });
              toast.show("עודכן", "📌");
              onClose();
            }}
            disabled={!title.trim()}
          >
            שמירה
          </button>
        </>
      }
    >
      <Field label="מה לעקוב">
        <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>

      <Field label="עדיפות">
        <PriorityPicker value={priority} onChange={setPriority} />
      </Field>

      <Field label="תחום">
        <AreaPicker areas={data.areas} value={areaId} onChange={setAreaId} />
      </Field>

      <button
        className="btn ghost block"
        onClick={() => {
          actions.toggleTrackItem(item.id);
          toast.show(item.done ? "חזר למעקב" : "טופל", item.done ? "📌" : "✅");
          onClose();
        }}
      >
        {item.done ? "החזרה למעקב" : "✅ סימון כטופל"}
      </button>
    </Sheet>
  );
}
