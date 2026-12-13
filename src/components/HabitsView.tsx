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
import { actions, getState, useData } from "../lib/store";
import type { AppData, Habit, HabitTier } from "../lib/types";
import {
  TIER_EMOJI,
  TIER_LABEL,
  TIER_XP,
  activeHabits,
  habitActiveSince,
  habitValue,
  habitStreak,
  habitTickMessage,
} from "../lib/selectors";
import { HABIT_LIBRARY, habitFromSuggestion } from "../lib/seed";
import { PALETTE, todayISO } from "../lib/util";
import { Sheet } from "./Sheet";
import {
  ColorPicker,
  ConfirmButton,
  Empty,
  EmojiPicker,
  Field,
  SectionTitle,
  Segmented,
  useToast,
} from "./ui";
import { AreaPicker } from "./pickers";
import { HabitHistory } from "./HabitHistory";
import { BonusActions, HabitBubbles, HabitWeek, LevelCard } from "./HabitsGame";
import { IconEdit, IconFlame, IconGrip, IconPlus } from "./icons";

const HABIT_EMOJIS = [
  "💧", "🪥", "🛏️", "📖", "🏋️", "🧠", "🧩", "🚶", "😴", "🧘",
  "📵", "✍️", "🏃", "🥗", "☀️", "🙏", "💊", "🚭", "🧹", "💰",
  "🎸", "🎯",
];

const TIERS: HabitTier[] = ["basic", "special"];
/**
 * The one that is actually habits. "special" is רשימת הפעולות, the list the
 * user writes themselves and prices themselves, so it gets its own section.
 */
const HABIT_TIERS: HabitTier[] = ["basic"];
const ACTIONS: HabitTier = "special";
/** How far back a tick still counts as "lately" for the surfaced list. */
const RECENT_DAYS = 14;

export function HabitsView() {
  const data = useData();
  const toast = useToast();
  /** השבוע doubles as the manage-your-habits screen. */
  const [editMode, setEditMode] = useState(false);
  const [editing, setEditing] = useState<Habit | null>(null);
  const [adding, setAdding] = useState(false);
  const [addingAction, setAddingAction] = useState(false);
  const [library, setLibrary] = useState(false);
  const [addMenu, setAddMenu] = useState(false);

  const habits = activeHabits(data);
  const today = todayISO();

  /** Tick a habit and celebrate anything worth celebrating. */
  const complete = (habit: Habit, next: boolean) => {
    const before = getState().data;
    actions.setHabitDone(habit.id, today, next);
    const hit = habitTickMessage(before, getState().data, habit);
    if (hit) toast.show(hit.msg, hit.emoji);
  };

  /** A cell in the week grid: today celebrates, an earlier day just records. */
  const toggleOn = (habit: Habit, iso: string, on: boolean) =>
    iso === today ? complete(habit, !on) : actions.setHabitDone(habit.id, iso, !on);

  const byTier = (tier: HabitTier) => habits.filter((h) => h.tier === tier);

  // MouseSensor + TouchSensor, never PointerSensor: with pointer events a touch
  // scroll starting on a row is captured as a drag. Only the grip listens.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 90, tolerance: 10 } }),
  );

  /**
   * Reorder within one tier. The list on screen is filtered to what is due
   * today, so the new order is spliced back into the tier's FULL order at the
   * slots the visible rows occupied — otherwise a drag would silently shuffle
   * the habits that happen to be hidden today.
   */
  const reorder = (tier: HabitTier, visible: Habit[]) => (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const vis = visible.map((h) => h.id);
    const from = vis.indexOf(String(active.id));
    const to = vis.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    const moved = arrayMove(vis, from, to);
    const full = byTier(tier).map((h) => h.id);
    const slots: number[] = [];
    full.forEach((id, i) => {
      if (vis.includes(id)) slots.push(i);
    });
    const next = [...full];
    slots.forEach((slot, k) => {
      next[slot] = moved[k];
    });
    // One flat list across every tier keeps the order values unique and stable.
    actions.reorderHabits(
      TIERS.flatMap((t) => (t === tier ? next : byTier(t).map((h) => h.id))),
    );
  };

  /** Edit mode: the same list, but for arranging rather than ticking. */
  const renderEditGroup = (tier: HabitTier, list: Habit[]) => (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={reorder(tier, list)}
    >
      <SortableContext items={list.map((h) => h.id)} strategy={verticalListSortingStrategy}>
        <div className="stack" style={{ gap: 8 }}>
          {list.map((h) => (
            <EditHabitRow
              key={h.id}
              habit={h}
              data={data}
              draggable={list.length > 1}
              onEdit={() => setEditing(h)}
            />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );

  /** The week grid shows what you have actually been doing lately. */
  const isRecent = (h: Habit) => habitActiveSince(data, h, RECENT_DAYS);

  return (
    <div className="stack">
      {/* Option ו׳: level and streak, today as bubbles, then the week per habit. */}
      {habits.length > 0 && <LevelCard />}

      {habits.length === 0 ? (
        <Empty
          emoji="🔥"
          title="עוד אין הרגלים"
          text="הרגל הוא דבר קטן שחוזר. התחל מספרייה מוכנה של הרגלים מומלצים, או צור אחד משלך."
          action={
            <div className="row" style={{ gap: 8 }}>
              <button className="btn primary" onClick={() => setLibrary(true)}>
                ספריית הרגלים
              </button>
              <button className="btn ghost" onClick={() => setAdding(true)}>
                הרגל משלי
              </button>
            </div>
          }
        />
      ) : (
        <>
          {/* ---- today's habits as tiles, then the week ----
              Only the basic ones are on screen by default; the rest — the
              demanding ones and your own actions — wait behind the bar. */}
          <HabitBubbles onEdit={setEditing} />

          {/* ---- the week: tick it, or switch to edit mode and manage it ---- */}
          <>
              <div className="row between" style={{ gap: 8 }}>
                <span className="tiny faint">
                  {editMode
                    ? "גרירה מסדרת · הקשה על העיפרון פותחת לעריכה"
                    : "סידור ועריכה של ההרגלים"}
                </span>
                <button
                  className={`add-btn ${editMode ? "on-area" : ""}`}
                  onClick={() => setEditMode((v) => !v)}
                  aria-pressed={editMode}
                >
                  {editMode ? "✓ סיום" : "✏️ עריכה"}
                </button>
              </div>

              {editMode ? (
                /* Manage everything you have, in one list per kind — this is
                   where היום's rows went when that tab was removed. */
                <>
                  {TIERS.map((tier) => {
                    const list = byTier(tier);
                    if (!list.length) return null;
                    return (
                      <div className="stack" style={{ gap: 8 }} key={tier}>
                        <SectionTitle
                          title={`${TIER_EMOJI[tier]} ${TIER_LABEL[tier]}`}
                          count={list.length}
                        />
                        {renderEditGroup(tier, list)}
                      </div>
                    );
                  })}
                  <button className="btn ghost block" onClick={() => setAddMenu(true)}>
                    <IconPlus size={17} /> הוספת הרגל או פעולה
                  </button>
                </>
              ) : (
                <>
                  <HabitWeek
                    pool={HABIT_TIERS.flatMap(byTier)}
                    auto={isRecent}
                    onToggle={toggleOn}
                    onEdit={setEditing}
                  />
                  <p className="tiny faint center" style={{ margin: 0 }}>
                    הקשה על יום מסמנת אותו · הרצף לא נשבר בימים שההרגל לא מתוזמן בהם
                  </p>

                  <BonusActions onEdit={setEditing} />

                  <HabitHistory />
                </>
              )}
          </>

        </>
      )}

      {/* One + button, one question. It used to open the library directly,
          which is not what a + means when you want your own habit. */}
      <button className="fab" onClick={() => setAddMenu(true)} aria-label="הוספה">
        <IconPlus size={24} />
      </button>

      {addMenu && (
        <Sheet title="מה מוסיפים?" onClose={() => setAddMenu(false)}>
          <button
            className="row-item"
            onClick={() => {
              setAddMenu(false);
              setLibrary(true);
            }}
          >
            <span className="pick-ico">📚</span>
            <span className="grow" style={{ minWidth: 0 }}>
              <span className="row-title">ספריית הרגלים</span>
              <span className="row-meta">הרגלים מומלצים, בלחיצה אחת</span>
            </span>
          </button>
          <button
            className="row-item"
            onClick={() => {
              setAddMenu(false);
              setAdding(true);
            }}
          >
            <span className="pick-ico">🔁</span>
            <span className="grow" style={{ minWidth: 0 }}>
              <span className="row-title">הרגל משלי</span>
              <span className="row-meta">משהו שחוזר — יומי או בימים שתבחר</span>
            </span>
          </button>
          <button
            className="row-item"
            onClick={() => {
              setAddMenu(false);
              setAddingAction(true);
            }}
          >
            <span className="pick-ico">{TIER_EMOJI[ACTIONS]}</span>
            <span className="grow" style={{ minWidth: 0 }}>
              <span className="row-title">פעולה חדשה</span>
              <span className="row-meta">חד־פעמי, ואפשר לקבוע כמה נקודות זה שווה</span>
            </span>
          </button>
        </Sheet>
      )}

      {library && (
        <HabitLibrary
          onClose={() => setLibrary(false)}
          onCustom={() => {
            setLibrary(false);
            setAdding(true);
          }}
        />
      )}
      {(adding || addingAction || editing) && (
        <HabitEditor
          habit={editing || undefined}
          defaultTier={addingAction ? ACTIONS : "basic"}
          onClose={() => {
            setAdding(false);
            setAddingAction(false);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

const DOW_SHORT = ["א", "ב", "ג", "ד", "ה", "ו", "ש"];

/**
 * A habit as it looks while you are arranging them: no cells to tick, just the
 * grip, what it is worth, when it runs, and the way into the editor.
 */
function EditHabitRow({
  habit,
  data,
  draggable,
  onEdit,
}: {
  habit: Habit;
  data: AppData;
  draggable: boolean;
  onEdit: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: habit.id, disabled: !draggable });
  const streak = habitStreak(data, habit);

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
      <div className="row-item" style={{ ["--area" as string]: habit.color }}>
        {draggable && (
          <button
            className="drag-handle"
            {...attributes}
            {...listeners}
            aria-label="גרירה לשינוי סדר"
          >
            <IconGrip size={15} />
          </button>
        )}
        <span style={{ fontSize: 19 }}>{habit.icon}</span>
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="row-title">{habit.title}</div>
          <div className="row-meta">
            <span className="tag" style={{ background: `${habit.color}22`, color: habit.color }}>
              {habitValue(habit)} נק׳
            </span>
            <span>{habit.days.length ? habit.days.map((d) => DOW_SHORT[d]).join(" ") : "כל יום"}</span>
            {habit.target ? (
              <span className="tabular">
                יעד {habit.target} {habit.unit || ""}
              </span>
            ) : null}
            {streak > 0 && (
              <span className="row" style={{ gap: 3, color: "var(--warn)" }}>
                <IconFlame size={12} /> {streak}
              </span>
            )}
          </div>
        </div>
        <button className="icon-btn ghost" onClick={onEdit} aria-label="עריכה">
          <IconEdit size={17} />
        </button>
      </div>
    </div>
  );
}

/** One-tap adding from the suggested library, grouped by tier. */
function HabitLibrary({
  onClose,
  onCustom,
}: {
  onClose: () => void;
  onCustom: () => void;
}) {
  const data = useData();
  const toast = useToast();
  const existing = new Set(data.habits.map((h) => h.title));

  return (
    <Sheet
      title="ספריית הרגלים"
      onClose={onClose}
      footer={
        <button className="btn ghost grow" onClick={onCustom}>
          יצירת הרגל משלי
        </button>
      }
    >
      <p className="small muted">
        התחל בקטן: הרגל אחד ששומרים עליו שבוע שווה יותר מחמישה שנשברים ביום השלישי.
      </p>

      {/* Only real habits are suggested — רשימת הפעולות is yours to write. */}
      {HABIT_TIERS.map((tier) => {
        const list = HABIT_LIBRARY.filter((s) => s.tier === tier);
        return (
          <Field key={tier} label={`${TIER_EMOJI[tier]} ${TIER_LABEL[tier]} · ${TIER_XP[tier]} נק׳ לסימון`}>
            <div className="stack" style={{ gap: 8 }}>
              {list.map((s) => {
                const added = existing.has(s.title);
                return (
                  <div
                    className="row-item"
                    key={s.key}
                    style={{ ["--area" as string]: s.color, opacity: added ? 0.5 : 1 }}
                  >
                    <span style={{ fontSize: 20 }}>{s.icon}</span>
                    <div className="grow" style={{ minWidth: 0 }}>
                      <div className="row-title">{s.title}</div>
                      <div className="row-meta">{s.hint}</div>
                    </div>
                    <button
                      className={`btn sm ${added ? "ghost" : "primary"}`}
                      disabled={added}
                      onClick={() => {
                        actions.addHabit(habitFromSuggestion(s));
                        toast.show(`${s.title} נוסף`, s.icon);
                      }}
                    >
                      {added ? "קיים" : "הוספה"}
                    </button>
                  </div>
                );
              })}
            </div>
          </Field>
        );
      })}
    </Sheet>
  );
}

function HabitEditor({
  habit,
  defaultTier = "basic",
  onClose,
}: {
  habit?: Habit;
  defaultTier?: HabitTier;
  onClose: () => void;
}) {
  const data = useData();
  const toast = useToast();
  const [title, setTitle] = useState(habit?.title ?? "");
  const [icon, setIcon] = useState(habit?.icon ?? "🎯");
  const [color, setColor] = useState(habit?.color ?? PALETTE[1]);
  const [tier, setTier] = useState<HabitTier>(habit?.tier ?? defaultTier);
  const [days, setDays] = useState<number[]>(habit?.days ?? []);
  const [target, setTarget] = useState(habit?.target?.toString() ?? "");
  const [unit, setUnit] = useState(habit?.unit ?? "");
  const [areaId, setAreaId] = useState<string | undefined>(habit?.areaId);
  const [xp, setXp] = useState(
    habit?.xp?.toString() ?? (habit?.tier === ACTIONS ? "" : `${TIER_XP[ACTIONS]}`),
  );

  const isAction = tier === ACTIONS;
  const canSave = title.trim().length > 0;

  const toggleDay = (d: number) =>
    setDays((list) => (list.includes(d) ? list.filter((x) => x !== d) : [...list, d].sort()));

  const save = () => {
    if (!canSave) return;
    const payload = {
      title: title.trim(),
      icon,
      color,
      tier,
      days,
      target: target ? Number(target) : undefined,
      unit: unit.trim() || undefined,
      areaId,
      // An action carries its own price. A habit is worth its tier, unless it
      // was once מתקדם and kept its 20; turning an action into a habit drops it.
      xp: isAction
        ? Number(xp) > 0
          ? Number(xp)
          : undefined
        : habit?.tier === "basic"
          ? habit.xp
          : undefined,
    };
    if (habit) actions.updateHabit(habit.id, payload);
    else actions.addHabit(payload);
    toast.show(habit ? "ההרגל עודכן" : "הרגל חדש נוסף", icon);
    onClose();
  };

  return (
    <Sheet
      title={
        isAction
          ? habit
            ? "עריכת פעולה"
            : "פעולה חדשה"
          : habit
            ? "עריכת הרגל"
            : "הרגל חדש"
      }
      onClose={onClose}
      footer={
        <>
          {habit && (
            <ConfirmButton
              label="מחיקה"
              onConfirm={() => {
                actions.deleteHabit(habit.id);
                toast.show("ההרגל נמחק", "🗑️");
                onClose();
              }}
              className="btn danger"
            />
          )}
          <button className="btn primary grow" onClick={save} disabled={!canSave}>
            {habit ? "שמירה" : "הוספה"}
          </button>
        </>
      }
    >
      <Field label={isAction ? "הפעולה" : "ההרגל"}>
        <input
          className="input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={isAction ? "לדוגמה: לתרום דם" : "לדוגמה: 10 דקות קריאה"}
        />
      </Field>

      {/* Two different things, not three difficulties: a habit repeats and is
          priced by its tier; an action is yours and you price it. */}
      <Field label="סוג">
        <Segmented
          value={isAction ? "action" : "habit"}
          onChange={(v) => setTier(v === "action" ? ACTIONS : "basic")}
          options={[
            { value: "habit", label: "🔁 הרגל" },
            { value: "action", label: `${TIER_EMOJI[ACTIONS]} פעולה` },
          ]}
        />
      </Field>

      {isAction ? (
        <Field label="נקודות לפעולה" hint="כמה הפעולה הזאת שווה — לבחירתכם">
          <input
            className="input"
            type="number"
            inputMode="numeric"
            min={1}
            value={xp}
            onChange={(e) => setXp(e.target.value)}
            placeholder={`${TIER_XP[ACTIONS]}`}
          />
        </Field>
      ) : null}

      <Field label="אייקון">
        <EmojiPicker value={icon} onChange={setIcon} options={HABIT_EMOJIS} />
      </Field>

      <Field label="צבע">
        <ColorPicker value={color} onChange={setColor} colors={PALETTE} />
      </Field>

      <Field
        label="באילו ימים?"
        hint={isAction ? "בלי בחירה — הפעולה זמינה בכל יום" : "בלי בחירה — ההרגל יופיע בכל יום"}
      >
        <div className="row" style={{ gap: 6 }}>
          {["א", "ב", "ג", "ד", "ה", "ו", "ש"].map((label, i) => (
            <button
              key={i}
              className={`chip grow ${days.includes(i) ? "on" : ""}`}
              style={{ justifyContent: "center", padding: 0 }}
              onClick={() => toggleDay(i)}
            >
              {label}
            </button>
          ))}
        </div>
      </Field>

      <div className="grid-2">
        <Field label="יעד יומי" hint="לא חובה · עם יעד מקבלים נקודות לפי כמה שהתקדמת, לא רק בסיום">
          <input
            className="input"
            type="number"
            inputMode="numeric"
            min={1}
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder="8"
          />
        </Field>
        <Field label="יחידה">
          <input
            className="input"
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            placeholder="כוסות"
          />
        </Field>
      </div>

      <Field label="תחום">
        <AreaPicker areas={data.areas} value={areaId} onChange={setAreaId} />
      </Field>

      {habit && (
        <button
          className="btn ghost block"
          onClick={() => {
            actions.updateHabit(habit.id, { archived: true });
            toast.show("ההרגל הועבר לארכיון", "📦");
            onClose();
          }}
        >
          העברה לארכיון (שומר את ההיסטוריה)
        </button>
      )}
    </Sheet>
  );
}
