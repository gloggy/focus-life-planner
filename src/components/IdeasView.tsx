import { useState } from "react";
import { actions, useData } from "../lib/store";
import { navigate } from "../lib/router";
import type { IdeaStatus, Note, NoteKind } from "../lib/types";
import { PALETTE, areaVars, gradAttr, relativeDay, toISO, todayISO } from "../lib/util";
import { Sheet } from "./Sheet";
import { ColorPicker, ConfirmButton, Field, useToast } from "./ui";
import { AreaCircles, AreaPicker } from "./pickers";
import { IconEdit, IconStar } from "./icons";

/** Ideas saved before the inbox existed have no status: they were kept. */
export function ideaStatus(n: Note): IdeaStatus {
  return n.status ?? "keep";
}

export const STATUS_META: Record<IdeaStatus, { label: string; emoji: string }> = {
  inbox: { label: "חדש", emoji: "📥" },
  keep: { label: "שמור", emoji: "🌱" },
  done: { label: "הפך לפעולה", emoji: "✅" },
  archived: { label: "בארכיון", emoji: "🗄️" },
};

export function noteKind(n: Note): NoteKind {
  return n.kind ?? "idea";
}

export const KIND_META: Record<NoteKind, { label: string; emoji: string; color: string }> = {
  idea: { label: "רעיון", emoji: "💡", color: "#facc15" },
  thought: { label: "מחשבה", emoji: "💭", color: "#a78bfa" },
};

/** The one choice made when writing something down: an idea, or a thought. */
export function KindToggle({
  value,
  onChange,
  small,
}: {
  value: NoteKind;
  onChange: (k: NoteKind) => void;
  small?: boolean;
}) {
  return (
    <div className={`kind-toggle ${small ? "sm" : ""}`} role="radiogroup" aria-label="סוג">
      {(["idea", "thought"] as NoteKind[]).map((k) => (
        <button
          key={k}
          className={`kind-opt ${value === k ? "on" : ""}`}
          style={{ ["--kind" as string]: KIND_META[k].color }}
          onClick={() => onChange(k)}
          role="radio"
          aria-checked={value === k}
        >
          {KIND_META[k].emoji} {KIND_META[k].label}
        </button>
      ))}
    </div>
  );
}

const titleOf = (n: Note) => (n.title || n.body).slice(0, 90);

/**
 * Express — the last step of an idea's life, and the one that makes it worth
 * having written down. Each of these turns it into something that happens, and
 * marks the idea as done so it leaves the inbox and the kept shelf.
 */
export const express = {
  toTask(n: Note) {
    actions.addTask({
      title: titleOf(n),
      notes: n.title ? n.body : undefined,
      scope: "day",
      priority: 2,
      areaId: n.areaId,
      dueDate: todayISO(),
      reminder: "at",
      repeat: "none",
    });
    actions.setIdeaStatus(n.id, "done");
  },
  toGoal(n: Note) {
    const g = actions.addGoal({
      title: titleOf(n),
      horizon: "short",
      priority: 2,
      metric: "milestones",
      current: 0,
      status: "active",
      milestones: [],
      areaId: n.areaId,
      why: n.essence || (n.title ? n.body : undefined),
    });
    actions.setIdeaStatus(n.id, "done");
    return g;
  },
  toTrack(n: Note) {
    actions.addTrackItem({ title: titleOf(n), priority: 2, areaId: n.areaId });
    actions.setIdeaStatus(n.id, "done");
  },
};

/**
 * Open an idea. Reading comes first — you tapped it to see what you wrote, not
 * to edit it — and עריכה turns the same sheet into the form.
 */
export function IdeaSheet({ note, onClose }: { note: Note; onClose: () => void }) {
  const data = useData();
  const toast = useToast();
  // Read the live copy: star/status taps inside the sheet change it.
  const live = data.notes.find((n) => n.id === note.id) ?? note;
  const [edit, setEdit] = useState(false);
  const [title, setTitle] = useState(live.title ?? "");
  const [body, setBody] = useState(live.body);
  const [essence, setEssence] = useState(live.essence ?? "");
  const [areaId, setAreaId] = useState<string | undefined>(live.areaId);
  const [tags, setTags] = useState((live.tags || []).join(", "));
  const [color, setColor] = useState<string | undefined>(live.color);
  const [kind, setKind] = useState<NoteKind>(noteKind(live));
  const kindMeta = KIND_META[noteKind(live)];

  const area = data.areas.find((a) => a.id === live.areaId);
  const status = ideaStatus(live);

  const star = (
    <button
      className={`star-btn ${live.pinned ? "on" : ""}`}
      onClick={() => actions.updateNote(live.id, { pinned: !live.pinned })}
      aria-label={live.pinned ? "ביטול סימון" : "סימון בכוכב"}
    >
      <IconStar size={18} />
    </button>
  );

  const move = (s: IdeaStatus, msg: string, emoji: string) => {
    actions.setIdeaStatus(live.id, s);
    toast.show(msg, emoji);
    onClose();
  };

  if (!edit) {
    return (
      <Sheet
        title={`${kindMeta.emoji} ${kindMeta.label}`}
        onClose={onClose}
        headerAction={star}
        footer={
          <>
            <ConfirmButton
              label="מחיקה"
              onConfirm={() => {
                actions.deleteNote(live.id);
                toast.show("נמחק", "🗑️");
                onClose();
              }}
              className="btn danger"
            />
            <button className="btn primary grow" onClick={() => setEdit(true)}>
              <IconEdit size={17} /> עריכה
            </button>
          </>
        }
      >
        <span className="idea-status-chip">
          {STATUS_META[status].emoji} {STATUS_META[status].label}
        </span>

        <article className="read">
          {live.title && <h3 className="read-title">{live.title}</h3>}
          <p className="read-body">{live.body}</p>

          {live.essence && (
            <div className="idea-essence">
              <span className="tiny faint">💎 השורה החשובה</span>
              <span>{live.essence}</span>
            </div>
          )}

          <div className="row wrap read-meta">
            {area && (
              <span className="area-tag" data-grad={gradAttr(area)} style={areaVars(area)}>
                <span className="area-tag-ico">{area.icon}</span>
                {area.name}
              </span>
            )}
            {(live.tags || []).map((t) => (
              <span className="tag" key={t}>
                #{t}
              </span>
            ))}
            <span className="tiny faint">
              עודכן {relativeDay(toISO(new Date(live.updatedAt)))}
            </span>
          </div>
        </article>

        {/* An idea is worth something when it turns into a thing you will
            actually do — that is the whole point of the inbox. */}
        {status !== "done" && (
          <div className="express-row">
            <button
              className="express-btn"
              onClick={() => {
                express.toTask(live);
                toast.show("נוספה משימה להיום", "✅");
                onClose();
              }}
            >
              <span>✅</span>משימה
            </button>
            <button
              className="express-btn"
              onClick={() => {
                const g = express.toGoal(live);
                onClose();
                navigate(`/aspiration/${g.id}`);
              }}
            >
              <span>🎯</span>מטרה
            </button>
            <button
              className="express-btn"
              onClick={() => {
                express.toTrack(live);
                toast.show("נוסף למעקב", "📌");
                onClose();
              }}
            >
              <span>📌</span>מעקב
            </button>
          </div>
        )}

        <div className="row" style={{ gap: 8 }}>
          {status !== "keep" && (
            <button
              className="btn ghost grow"
              onClick={() => move("keep", "נשמר לפיתוח", "🌱")}
            >
              🌱 לשמור
            </button>
          )}
          {status !== "archived" && (
            <button
              className="btn ghost grow"
              onClick={() => move("archived", "הועבר לארכיון", "🗄️")}
            >
              🗄️ לארכיון
            </button>
          )}
        </div>
      </Sheet>
    );
  }

  const save = () => {
    actions.updateNote(live.id, {
      title: title.trim() || undefined,
      body: body.trim(),
      essence: essence.trim() || undefined,
      areaId,
      tags: tags
        .split(",")
        .map((t) => t.trim().replace(/^#/, ""))
        .filter(Boolean),
      color,
      kind,
    });
    toast.show("נשמר", KIND_META[kind].emoji);
    setEdit(false);
  };

  return (
    <Sheet
      title={`עריכת ${KIND_META[kind].label}`}
      onClose={onClose}
      headerAction={star}
      footer={
        <>
          <button className="btn ghost" onClick={() => setEdit(false)}>
            ביטול
          </button>
          <button className="btn primary grow" onClick={save}>
            שמירה
          </button>
        </>
      }
    >
      <Field label="סוג">
        <KindToggle value={kind} onChange={setKind} />
      </Field>

      <Field label="כותרת" hint="לא חובה — שורה אחת שתזכיר לך על מה מדובר">
        <input
          className="input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="הרעיון בשורה"
        />
      </Field>

      <Field label="התוכן">
        <textarea
          className="textarea note-input"
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
      </Field>

      {/* Distill: coming back to an idea later, what is actually the point? */}
      <Field
        label="💎 השורה החשובה"
        hint="כשחוזרים לרעיון אחרי כמה ימים — מה באמת חשוב בו, במשפט אחד"
      >
        <input
          className="input"
          value={essence}
          onChange={(e) => setEssence(e.target.value)}
          placeholder="העיקר, בלי כל השאר"
        />
      </Field>

      <Field label="תחום">
        <AreaPicker areas={data.areas} value={areaId} onChange={setAreaId} />
      </Field>

      <Field label="תגיות" hint="מופרדות בפסיק — לדוגמה: קניות, פרויקט">
        <input
          className="input"
          value={tags}
          onChange={(e) => setTags(e.target.value)}
          placeholder="לזכור, לקרוא"
        />
      </Field>

      <Field label="צבע" hint="נכנס לתוקף כשאין תחום">
        <div className="row wrap" style={{ gap: 8 }}>
          <button
            className={`swatch ${!color ? "on" : ""}`}
            style={{ background: "var(--surface-2)" }}
            onClick={() => setColor(undefined)}
            aria-label="ללא צבע"
          />
          <ColorPicker value={color || ""} onChange={setColor} colors={PALETTE} />
        </div>
      </Field>
    </Sheet>
  );
}

/**
 * A new idea with everything it can carry — for when one line is not enough.
 * The quick line above the inbox stays the fast way in; this is the long one.
 */
export function NewIdeaSheet({
  onClose,
  initialKind = "idea",
}: {
  onClose: () => void;
  initialKind?: NoteKind;
}) {
  const data = useData();
  const toast = useToast();
  const [kind, setKind] = useState<NoteKind>(initialKind);
  const isThought = kind === "thought";
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [essence, setEssence] = useState("");
  const [areaId, setAreaId] = useState<string | undefined>(undefined);
  const [tags, setTags] = useState("");
  const [status, setStatus] = useState<IdeaStatus>("keep");

  const canSave = body.trim().length > 0 || title.trim().length > 0;

  const save = () => {
    if (!canSave) return;
    actions.addNote({
      title: title.trim() || undefined,
      body: body.trim() || title.trim(),
      essence: essence.trim() || undefined,
      areaId,
      tags: tags
        .split(",")
        .map((t) => t.trim().replace(/^#/, ""))
        .filter(Boolean),
      status,
      kind,
    });
    toast.show(status === "inbox" ? "נכנס לתיבה" : "נשמר ברעיונות", KIND_META[kind].emoji);
    onClose();
  };

  return (
    <Sheet
      title={isThought ? "מחשבה חדשה" : "רעיון חדש"}
      onClose={onClose}
      footer={
        <button className="btn primary grow" onClick={save} disabled={!canSave}>
          שמירה
        </button>
      }
    >
      <Field label="מה זה?">
        <KindToggle value={kind} onChange={setKind} />
      </Field>

      <Field label="כותרת">
        <input
          className="input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={isThought ? "המחשבה בכמה מילים" : "הרעיון בכמה מילים"}
        />
      </Field>

      <Field label={isThought ? "המחשבה" : "הרעיון"}>
        <textarea
          className="textarea note-input"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={
            isThought ? "מה עובר לך בראש — בלי לסדר, בלי לשפוט…" : "כל הפרטים — למה, איך, מה צריך…"
          }
          style={{ minHeight: 130 }}
        />
      </Field>

      <Field label="💎 השורה החשובה" hint="לא חובה — העיקר, במשפט אחד">
        <input
          className="input"
          value={essence}
          onChange={(e) => setEssence(e.target.value)}
          placeholder={isThought ? "מה הכי חשוב במחשבה הזו" : "מה הכי חשוב ברעיון הזה"}
        />
      </Field>

      <Field label="נושא">
        <AreaCircles areas={data.areas} value={areaId} onChange={setAreaId} />
      </Field>

      <Field label="תגיות" hint="מופרדות בפסיק">
        <input
          className="input"
          value={tags}
          onChange={(e) => setTags(e.target.value)}
          placeholder="פרויקט, מתנה"
        />
      </Field>

      <Field label="לאן?">
        <div className="row" style={{ gap: 6 }}>
          <button
            className={`chip grow ${status === "keep" ? "on" : ""}`}
            onClick={() => setStatus("keep")}
          >
            🌱 לשמורים
          </button>
          <button
            className={`chip grow ${status === "inbox" ? "on" : ""}`}
            onClick={() => setStatus("inbox")}
          >
            📥 לתיבה
          </button>
        </div>
      </Field>
    </Sheet>
  );
}
