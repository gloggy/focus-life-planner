import { useState } from "react";
import { actions, useData } from "../lib/store";
import { navigate } from "../lib/router";
import type { Goal, GoalHorizon, GoalMetric, GoalStatus, Priority } from "../lib/types";
import { goalProgress } from "../lib/selectors";
import {
  PRIORITY_COLOR,
  PRIORITY_LABEL,
  daysUntil,
  formatDayMonth,
  fromISO,
} from "../lib/util";
import { Sheet } from "./Sheet";
import {
  Bar,
  Check,
  ConfirmButton,
  Empty,
  Field,
  Segmented,
  useToast,
} from "./ui";
import { AreaPicker, DatePicker, PriorityPicker } from "./pickers";
import { IconChevronLeft } from "./icons";
import { Milestones } from "./Milestones";

const HORIZON_LABEL: Record<GoalHorizon, string> = {
  short: "טווח קצר",
  long: "טווח ארוך",
};

/** Full page for one aspiration: the plan and the progress, nothing else. */
export function AspirationDetail({ id }: { id: string }) {
  const data = useData();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);

  const goal = data.goals.find((g) => g.id === id);
  if (!goal) {
    return (
      <Empty
        emoji="🔍"
        title="הפריט לא נמצא"
        text="ייתכן שנמחקה."
        action={
          <button className="btn primary" onClick={() => navigate("/wall")}>
            חזרה לקיר המטרות
          </button>
        }
      />
    );
  }

  const area = data.areas.find((a) => a.id === goal.areaId);
  const progress = goalProgress(goal);
  const left = goal.targetDate ? daysUntil(goal.targetDate) : null;
  const linked = data.tasks.filter((t) => t.goalId === goal.id);

  return (
    <div className="stack" style={{ ["--area" as string]: area?.color || "var(--accent)" }}>
      <button className="link-btn row" onClick={() => navigate("/wall")} style={{ gap: 4 }}>
        <span style={{ display: "grid", transform: "scaleX(-1)" }}>
          <IconChevronLeft size={16} />
        </span>
        קיר המטרות
      </button>

      <div className="area-hero" style={{ alignItems: "flex-start" }}>
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="row wrap" style={{ gap: 6 }}>
            <span className="tag">{HORIZON_LABEL[goal.horizon]}</span>
            <span
              className="tag"
              style={{
                background: `${PRIORITY_COLOR[goal.priority]}22`,
                color: PRIORITY_COLOR[goal.priority],
              }}
            >
              {PRIORITY_LABEL[goal.priority]}
            </span>
            {area && (
              <span className="tag" style={{ background: `${area.color}22`, color: area.color }}>
                {area.icon} {area.name}
              </span>
            )}
          </div>
          <h1 style={{ fontSize: 21, marginTop: 8 }}>{goal.title}</h1>
          {goal.why && (
            <p className="small muted" style={{ marginTop: 4, fontStyle: "italic" }}>
              „{goal.why}”
            </p>
          )}
          {goal.targetDate && (
            <p className="tiny faint" style={{ marginTop: 6 }}>
              יעד: {formatDayMonth(fromISO(goal.targetDate))}
              {left != null && left >= 0 && ` · עוד ${left} ימים`}
            </p>
          )}
        </div>
      </div>

      {/* ---- progress ---- */}
      <div className="card">
        <div className="row between" style={{ marginBottom: 8 }}>
          <h2 style={{ fontSize: 16 }}>ההתקדמות</h2>
          <span style={{ fontWeight: 800, fontSize: 18 }}>{Math.round(progress * 100)}%</span>
        </div>
        <Bar progress={progress} />

        {goal.metric === "percent" && (
          <div className="row" style={{ gap: 10, marginTop: 14 }}>
            {[0, 25, 50, 75, 100].map((p) => (
              <button
                key={p}
                className={`chip grow ${Math.round(goal.current || 0) === p ? "on" : ""}`}
                style={{ justifyContent: "center" }}
                onClick={() => actions.updateGoal(goal.id, { current: p })}
              >
                {p}%
              </button>
            ))}
          </div>
        )}

        {goal.metric === "number" && (
          <div className="row" style={{ gap: 10, marginTop: 14 }}>
            <button
              className="icon-btn"
              onClick={() => actions.updateGoal(goal.id, { current: Math.max(0, (goal.current || 0) - 1) })}
              aria-label="הפחת"
            >
              −
            </button>
            <div className="grow center tabular" style={{ fontSize: 20, fontWeight: 800 }}>
              {goal.current || 0}
              <span className="small faint"> / {goal.target || 0} {goal.unit || ""}</span>
            </div>
            <button
              className="icon-btn"
              onClick={() => actions.updateGoal(goal.id, { current: (goal.current || 0) + 1 })}
              aria-label="הוסף"
            >
              +
            </button>
          </div>
        )}

        {goal.metric === "milestones" && <Milestones goal={goal} />}
      </div>

      {/* ---- the plan ---- */}
      <div className="card">
        <div className="row between">
          <h2 style={{ fontSize: 16 }}>התוכנית שלי</h2>
          <button className="link-btn" onClick={() => setPlanOpen(true)}>
            {goal.plan ? "עריכה" : "כתיבה"}
          </button>
        </div>
        {goal.plan ? (
          <p className="small" style={{ whiteSpace: "pre-wrap", marginTop: 10, lineHeight: 1.65 }}>
            {goal.plan}
          </p>
        ) : (
          <p className="small muted" style={{ marginTop: 8 }}>
            איך בדיוק זה הולך לקרות? מה עושים כל שבוע, מה הצעד הראשון, מה יכול לעצור אותך.
          </p>
        )}
      </div>

      {/* ---- linked tasks ---- */}
      {linked.length > 0 && (
        <div className="card">
          <h2 style={{ fontSize: 16, marginBottom: 8 }}>משימות מקושרות</h2>
          <div className="stack" style={{ gap: 6 }}>
            {linked.map((t) => (
              <div className="row" key={t.id} style={{ gap: 8 }}>
                <Check on={t.done} onClick={() => actions.toggleTask(t.id)} label={t.title} />
                <span
                  className="small grow"
                  style={{ textDecoration: t.done ? "line-through" : undefined, opacity: t.done ? 0.6 : 1 }}
                >
                  {t.title}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="row" style={{ gap: 10 }}>
        {goal.status === "active" ? (
          <>
            <button
              className="btn primary grow"
              onClick={() => {
                actions.updateGoal(goal.id, { status: "done", completedAt: Date.now() });
                toast.show(goal.horizon === "long" ? "שאיפה הושגה! 🏆" : "מטרה הושגה! 🏆");
              }}
            >
              השגתי 🏆
            </button>
            <button
              className="btn ghost"
              onClick={() => actions.updateGoal(goal.id, { status: "paused" })}
            >
              השהיה
            </button>
          </>
        ) : (
          <button
            className="btn primary grow"
            onClick={() =>
              actions.updateGoal(goal.id, { status: "active", completedAt: undefined })
            }
          >
            החזרה לפעילות
          </button>
        )}
        <button className="btn ghost" onClick={() => setEditing(true)}>
          עריכה
        </button>
      </div>

      {editing && (
        <AspirationEditor
          goal={goal}
          horizon={goal.horizon}
          onClose={() => setEditing(false)}
        />
      )}
      {planOpen && (
        <Sheet
          title="התוכנית שלי"
          onClose={() => setPlanOpen(false)}
          footer={
            <button
              className="btn primary grow"
              onClick={() => {
                const el = document.getElementById("plan-text") as HTMLTextAreaElement | null;
                actions.setGoalPlan(goal.id, el?.value ?? "");
                toast.show("התוכנית נשמרה", "📝");
                setPlanOpen(false);
              }}
            >
              שמירה
            </button>
          }
        >
          <Field label="איך משיגים את זה?" hint="שורות, נקודות, איך שנוח לך">
            <textarea
              id="plan-text"
              className="textarea"
              defaultValue={goal.plan ?? ""}
              placeholder={`לדוגמה:
• כל יום ראשון לתכנן את השבוע
• 3 אימונים בשבוע, גם כשאין חשק
• הצעד הראשון: להירשם לחדר כושר`}
              style={{ minHeight: 280, fontSize: 16, lineHeight: 1.6 }}
            />
          </Field>
        </Sheet>
      )}
    </div>
  );
}

export function AspirationEditor({
  goal,
  horizon,
  onClose,
}: {
  goal?: Goal;
  horizon: GoalHorizon;
  onClose: () => void;
}) {
  const data = useData();
  const toast = useToast();
  const [title, setTitle] = useState(goal?.title ?? "");
  const [why, setWhy] = useState(goal?.why ?? "");
  const [hz, setHz] = useState<GoalHorizon>(goal?.horizon ?? horizon);
  const [areaId, setAreaId] = useState<string | undefined>(goal?.areaId);
  const [priority, setPriority] = useState<Priority>(goal?.priority ?? 2);
  const [metric, setMetric] = useState<GoalMetric>(goal?.metric ?? "milestones");
  const [target, setTarget] = useState(goal?.target?.toString() ?? "");
  const [current, setCurrent] = useState(goal?.current?.toString() ?? "");
  const [unit, setUnit] = useState(goal?.unit ?? "");
  const [targetDate, setTargetDate] = useState<string | undefined>(goal?.targetDate);

  const canSave = title.trim().length > 0;

  const save = () => {
    if (!canSave) return;
    const payload = {
      title: title.trim(),
      why: why.trim() || undefined,
      horizon: hz,
      areaId,
      priority,
      metric,
      target: target ? Number(target) : undefined,
      current: current ? Number(current) : 0,
      unit: unit.trim() || undefined,
      targetDate,
      status: goal?.status ?? ("active" as GoalStatus),
      milestones: goal?.milestones ?? [],
      plan: goal?.plan,
    };
    if (goal) actions.updateGoal(goal.id, payload);
    else {
      const created = actions.addGoal(payload);
      navigate(`/aspiration/${created.id}`);
    }
    const noun = hz === "long" ? "שאיפה" : "מטרה";
    toast.show(goal ? `ה${noun} עודכנה` : `${noun} חדשה נוצרה`, "🎯");
    onClose();
  };

  return (
    <Sheet
      title={`${goal ? "עריכת" : ""} ${hz === "long" ? "שאיפה" : "מטרה"}${goal ? "" : " חדשה"}`.trim()}
      onClose={onClose}
      footer={
        <>
          {goal && (
            <ConfirmButton
              label="מחיקה"
              onConfirm={() => {
                actions.deleteGoal(goal.id);
                toast.show(hz === "long" ? "השאיפה נמחקה" : "המטרה נמחקה", "🗑️");
                onClose();
                navigate("/wall");
              }}
              className="btn danger"
            />
          )}
          <button className="btn primary grow" onClick={save} disabled={!canSave}>
            {goal ? "שמירה" : "יצירה"}
          </button>
        </>
      }
    >
      <Field label="השאיפה">
        <input
          className="input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="לדוגמה: לסיים את התואר בהצטיינות"
        />
      </Field>

      <Field label="טווח">
        <Segmented
          value={hz}
          onChange={setHz}
          options={[
            { value: "short", label: "טווח קצר" },
            { value: "long", label: "טווח ארוך" },
          ]}
        />
      </Field>

      <Field label="למה זה חשוב לי?" hint="הסיבה היא מה שמחזיק אותך ביום קשה">
        <textarea
          className="textarea"
          value={why}
          onChange={(e) => setWhy(e.target.value)}
          placeholder="כי אני רוצה להוכיח לעצמי שאני מסוגל"
          style={{ minHeight: 76 }}
        />
      </Field>

      <Field label="עדיפות">
        <PriorityPicker value={priority} onChange={setPriority} />
      </Field>

      <Field label="תחום">
        <AreaPicker areas={data.areas} value={areaId} onChange={setAreaId} />
      </Field>

      <Field label="איך נמדוד התקדמות?">
        <Segmented
          value={metric}
          onChange={setMetric}
          options={[
            { value: "milestones", label: "אבני דרך" },
            { value: "percent", label: "אחוזים" },
            { value: "number", label: "מספר" },
          ]}
        />
      </Field>

      {metric === "number" && (
        <div className="grid-3">
          <Field label="יעד">
            <input
              className="input"
              type="number"
              inputMode="decimal"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder="10"
            />
          </Field>
          <Field label="כרגע">
            <input
              className="input"
              type="number"
              inputMode="decimal"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              placeholder="0"
            />
          </Field>
          <Field label="יחידה">
            <input
              className="input"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              placeholder="ק״מ"
            />
          </Field>
        </div>
      )}

      <DatePicker label="תאריך יעד" value={targetDate} onChange={setTargetDate} />
    </Sheet>
  );
}
