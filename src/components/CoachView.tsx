import { useState, useSyncExternalStore } from "react";
import { actions, useData } from "../lib/store";
import { navigate } from "../lib/router";
import { digestState, onDigestChange } from "../lib/digest";
import {
  QUICK,
  answerQuestion,
  answerSuggestion,
  coachSnapshot,
  loadCoach,
  onCoachChange,
  tellCoach,
  type CoachQuestion,
  type CoachSuggestion,
} from "../lib/coach";
import type { Area, Task, TaskStage } from "../lib/types";
import { STAGE_EMOJI, STAGE_LABEL } from "../lib/types";
import { areaVars, formatDayMonth, gradAttr, relativeDay } from "../lib/util";
import { Empty, SectionTitle, Stat, useToast } from "./ui";

const STATUS: Record<string, { label: string; color: string }> = {
  good: { label: "מתקדם", color: "var(--good, #34d399)" },
  watch: { label: "לשים לב", color: "#fbbf24" },
  stuck: { label: "תקוע", color: "var(--bad, #fb7185)" },
};

const stageOf = (t: Task): TaskStage => t.stage ?? "todo";
const STAGES: TaskStage[] = ["idea", "todo", "doing"];

/**
 * 🧭 הסוכן — the task coach. Tonight's check-in from the cloud agent (questions
 * to answer in one tap, suggestions to accept), and underneath, the board it
 * works from: every life area with what is שוקל / לעשות / בתהליך.
 */
export function CoachView() {
  const data = useData();
  const toast = useToast();
  const key = useSyncExternalStore(onDigestChange, () => digestState().key);
  const coach = useSyncExternalStore(onCoachChange, coachSnapshot);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState("");

  const checkin = coach?.checkin;
  const answered = new Map((coach?.answers ?? []).map((a) => [a.qid, a]));

  const refresh = async () => {
    setLoading(true);
    try {
      await loadCoach();
    } catch {
      toast.show("השרת לא זמין כרגע", "⚠️");
    }
    setLoading(false);
  };

  const open = data.tasks.filter((t) => !t.done);
  const weekAgo = Date.now() - 7 * 86_400_000;
  const doneWeek = data.tasks.filter((t) => t.done && (t.completedAt ?? 0) > weekAgo).length;

  return (
    <div className="stack">
      {!key ? (
        <Empty
          emoji="🧭"
          title="הסוכן צריך את קוד הדוח"
          text="הסוכן משתמש באותו קוד אישי של דוח הבוקר. הזן אותו בהגדרות וחזור לכאן."
          action={
            <button className="btn primary" onClick={() => navigate("/settings")}>
              להגדרות
            </button>
          }
        />
      ) : !checkin ? (
        <div className="card">
          <div style={{ fontWeight: 800, fontSize: 17 }}>🧭 הסוכן עוד לא עשה צ׳ק-אין</div>
          <p className="small muted" style={{ marginTop: 6 }}>
            הוא רואה את המשימות שלך מכאן, ובערב הראשון שלו יכתוב תמונת מצב ושאלות. בינתיים אפשר
            לסמן לכל משימה אם אתה שוקל, צריך לעשות או כבר בתהליך.
          </p>
          <button className="btn sm ghost" onClick={refresh} disabled={loading} style={{ marginTop: 8 }}>
            {loading ? "בודק…" : "לבדוק שוב"}
          </button>
        </div>
      ) : (
        <>
          <div className="card">
            <div className="row between" style={{ alignItems: "flex-start", gap: 8 }}>
              <div style={{ fontWeight: 800, fontSize: 17 }}>🧭 {checkin.headline}</div>
              <button className="btn sm ghost" onClick={refresh} disabled={loading}>
                {loading ? "…" : "רענון"}
              </button>
            </div>
            {coach?.checkinAt && (
              <div className="tiny faint">צ׳ק-אין מ{formatDayMonth(new Date(coach.checkinAt))}</div>
            )}
            {checkin.summary && (
              <p className="small" style={{ marginTop: 8, whiteSpace: "pre-wrap" }}>
                {checkin.summary}
              </p>
            )}
          </div>

          {!!checkin.focus?.length && (
            <>
              <SectionTitle title="🎯 הכי חשוב עכשיו" />
              <div className="card stack" style={{ gap: 6 }}>
                {checkin.focus.map((f, i) => (
                  <div key={i} className="small">
                    {i + 1}. {f}
                  </div>
                ))}
              </div>
            </>
          )}

          {!!checkin.questions?.length && (
            <>
              <SectionTitle
                title="💬 הסוכן שואל"
                count={`${checkin.questions.filter((q) => answered.has(q.id)).length}/${checkin.questions.length}`}
              />
              <div className="stack" style={{ gap: 8 }}>
                {checkin.questions.map((q) => (
                  <QuestionCard
                    key={q.id}
                    q={q}
                    area={data.areas.find((a) => a.id === q.areaId)}
                    task={data.tasks.find((t) => t.id === q.taskId)}
                    answer={answered.get(q.id)}
                  />
                ))}
              </div>
            </>
          )}

          {!!checkin.suggestions?.length && (
            <>
              <SectionTitle title="💡 הצעות" />
              <div className="stack" style={{ gap: 8 }}>
                {checkin.suggestions.map((s) => (
                  <SuggestionCard
                    key={s.id}
                    s={s}
                    task={data.tasks.find((t) => t.id === s.taskId)}
                    area={data.areas.find((a) => a.id === s.areaId)}
                    answer={answered.get(s.id)?.choice}
                  />
                ))}
              </div>
            </>
          )}
        </>
      )}

      {key && (
        <div className="card stack" style={{ gap: 8 }}>
          <div style={{ fontWeight: 700 }}>✍️ לספר לסוכן משהו</div>
          <textarea
            className="textarea"
            rows={2}
            value={msg}
            onChange={(e) => setMsg(e.target.value)}
            placeholder="למשל: סיימתי את הדו״ח במעבדה, ואני שוקל להתחיל לרוץ"
          />
          <button
            className="btn primary sm"
            disabled={!msg.trim()}
            onClick={() => {
              void tellCoach(msg.trim());
              setMsg("");
              toast.show("הסוכן יקרא את זה בצ׳ק-אין הבא", "🧭");
            }}
          >
            שליחה
          </button>
        </div>
      )}

      <div className="grid-3">
        <Stat value={open.filter((t) => stageOf(t) === "doing").length} label="בתהליך" />
        <Stat value={open.filter((t) => stageOf(t) === "todo").length} label="לעשות" />
        <Stat value={doneWeek} label="בוצעו השבוע" tone="pos" />
      </div>

      <SectionTitle title="🗂️ תמונת מצב לפי תחום" />
      <div className="stack" style={{ gap: 8 }}>
        {[...data.areas]
          .sort((a, b) => a.order - b.order)
          .map((a) => (
            <AreaBoard
              key={a.id}
              area={a}
              tasks={open.filter((t) => t.areaId === a.id)}
              note={checkin?.areas?.find((x) => x.areaId === a.id || x.name === a.name)}
            />
          ))}
        {open.some((t) => !t.areaId || !data.areas.some((a) => a.id === t.areaId)) && (
          <AreaBoard
            tasks={open.filter((t) => !t.areaId || !data.areas.some((a) => a.id === t.areaId))}
          />
        )}
      </div>
    </div>
  );
}

function QuestionCard({
  q,
  area,
  task,
  answer,
}: {
  q: CoachQuestion;
  area?: Area;
  task?: Task;
  answer?: { choice?: string; text?: string };
}) {
  const [text, setText] = useState("");
  const [showText, setShowText] = useState(q.kind === "open");
  const isStatus = (q.kind ?? (q.taskId ? "status" : "open")) === "status";
  const choices = isStatus && task ? QUICK : (q.options ?? []).map((o) => ({ value: o, label: o }));

  if (answer) {
    const label = QUICK.find((x) => x.value === answer.choice)?.label ?? answer.choice;
    return (
      <div className="card tight" style={{ opacity: 0.6 }}>
        <div className="small">✓ {q.text}</div>
        <div className="tiny faint">{[label, answer.text].filter(Boolean).join(" · ")}</div>
      </div>
    );
  }

  return (
    <div className="card tinted stack" style={{ gap: 8, ...areaVars(area) }} data-grad={gradAttr(area)}>
      <div className="small" style={{ fontWeight: 600 }}>
        {area && <span>{area.icon} </span>}
        {q.text}
      </div>
      {task && (
        <div className="tiny faint">
          {STAGE_EMOJI[stageOf(task)]} {task.title}
          {task.dueDate && ` · ${relativeDay(task.dueDate)}`}
        </div>
      )}
      {!!choices.length && (
        <div className="row wrap" style={{ gap: 6 }}>
          {choices.map((c) => (
            <button key={c.value} className="chip sm" onClick={() => void answerQuestion(q, c.value, text.trim() || undefined)}>
              {c.label}
            </button>
          ))}
          {!showText && (
            <button className="chip sm" onClick={() => setShowText(true)}>
              ✍️ במילים
            </button>
          )}
        </div>
      )}
      {(showText || !choices.length) && (
        <div className="row" style={{ gap: 6 }}>
          <input
            className="input grow"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="תשובה קצרה"
            onKeyDown={(e) => {
              if (e.key === "Enter" && text.trim()) void answerQuestion(q, undefined, text.trim());
            }}
          />
          <button className="btn sm primary" disabled={!text.trim()} onClick={() => void answerQuestion(q, undefined, text.trim())}>
            שליחה
          </button>
        </div>
      )}
    </div>
  );
}

function SuggestionCard({
  s,
  task,
  area,
  answer,
}: {
  s: CoachSuggestion;
  task?: Task;
  area?: Area;
  answer?: string;
}) {
  const what =
    s.kind === "addTask"
      ? `משימה חדשה: ${s.title}`
      : s.kind === "addSubtask"
        ? `צעד הבא ל"${task?.title ?? "משימה"}": ${s.title}`
        : `להעביר את "${task?.title ?? "משימה"}" ל${s.stage ? STAGE_LABEL[s.stage] : ""}`;
  return (
    <div className="card tight stack" style={{ gap: 6, opacity: answer ? 0.6 : 1, ...areaVars(area) }}>
      <div className="small" style={{ fontWeight: 600 }}>
        {area && <span>{area.icon} </span>}
        {what}
        {s.dueDate && <span className="tiny faint"> · {relativeDay(s.dueDate)}</span>}
      </div>
      {s.why && <div className="tiny faint">{s.why}</div>}
      {answer ? (
        <div className="tiny faint">{answer === "accepted" ? "✓ נוסף" : "✕ לא"}</div>
      ) : (
        <div className="row" style={{ gap: 6 }}>
          <button className="btn sm primary" onClick={() => void answerSuggestion(s, true)}>
            כן, להוסיף
          </button>
          <button className="btn sm ghost" onClick={() => void answerSuggestion(s, false)}>
            לא עכשיו
          </button>
        </div>
      )}
    </div>
  );
}

function AreaBoard({
  area,
  tasks,
  note,
}: {
  area?: Area;
  tasks: Task[];
  note?: { status?: string; note?: string };
}) {
  const [open, setOpen] = useState(false);
  const count = (s: TaskStage) => tasks.filter((t) => stageOf(t) === s).length;
  const st = note?.status ? STATUS[note.status] : undefined;
  return (
    <div className="card tinted" style={areaVars(area)} data-grad={gradAttr(area)}>
      <button
        className="row between"
        style={{ width: "100%", background: "none", border: 0, padding: 0, color: "inherit", textAlign: "start" }}
        onClick={() => setOpen((o) => !o)}
      >
        <span style={{ fontWeight: 700 }}>
          {area ? `${area.icon} ${area.name}` : "📥 בלי תחום"}
        </span>
        <span className="tiny faint tabular">
          💭 {count("idea")} · 📌 {count("todo")} · 🔄 {count("doing")}
        </span>
      </button>
      {(st || note?.note) && (
        <div className="tiny" style={{ marginTop: 4 }}>
          {st && <span style={{ color: st.color, fontWeight: 700 }}>{st.label}</span>}
          {st && note?.note && " · "}
          {note?.note}
        </div>
      )}
      {open && (
        <div className="stack" style={{ gap: 10, marginTop: 10 }}>
          {tasks.length === 0 && <div className="tiny faint">אין משימות פתוחות בתחום הזה.</div>}
          {STAGES.map((s) => {
            const list = tasks.filter((t) => stageOf(t) === s);
            if (!list.length) return null;
            return (
              <div key={s} className="stack" style={{ gap: 6 }}>
                <div className="tiny" style={{ fontWeight: 700 }}>
                  {STAGE_EMOJI[s]} {STAGE_LABEL[s]}
                </div>
                {list.map((t) => (
                  <BoardRow key={t.id} t={t} />
                ))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function BoardRow({ t }: { t: Task }) {
  const stage = stageOf(t);
  return (
    <div className="row" style={{ gap: 6, alignItems: "center" }}>
      <button className="chip sm" title="בוצע" onClick={() => actions.toggleTask(t.id)}>
        ✓
      </button>
      <span className="small grow" style={{ minWidth: 0 }}>
        {t.title}
        {t.dueDate && <span className="tiny faint"> · {relativeDay(t.dueDate)}</span>}
      </span>
      {STAGES.filter((s) => s !== stage).map((s) => (
        <button
          key={s}
          className="chip sm"
          title={STAGE_LABEL[s]}
          onClick={() => actions.updateTask(t.id, { stage: s === "todo" ? undefined : s })}
        >
          {STAGE_EMOJI[s]}
        </button>
      ))}
    </div>
  );
}
