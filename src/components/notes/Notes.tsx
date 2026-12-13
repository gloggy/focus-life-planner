import { useEffect, useMemo, useRef, useState } from "react";
import { actions, legacyCategory, useData } from "../../lib/store";
import { navigate } from "../../lib/router";
import type { Note, NoteCategory, NoteStyle } from "../../lib/types";
import { relativeDay, toISO } from "../../lib/util";
import { Sheet } from "../Sheet";
import { ColorPicker, ConfirmButton, Field, useToast } from "../ui";
import { express } from "../IdeasView";
import {
  IconBook,
  IconBriefcase,
  IconBulb,
  IconCart,
  IconChecklist,
  IconChef,
  IconChevronLeft,
  IconCoin,
  IconFolder,
  IconGrad,
  IconHeart,
  IconHome,
  IconLock,
  IconMusic,
  IconPlane,
  IconPlus,
  IconSearch,
  IconStar,
  IconTarget,
  IconThought,
} from "../icons";

/**
 * פתקים — Samsung-Notes style.
 *
 * The top is the categories: big coloured cards, each its own name, icon,
 * colour and paper. Below them, the latest notes from all of them. A note
 * opens on its category's paper (plain, lined, squared or dotted) and saves
 * itself when closed. The old idea / thought split became two categories.
 */

const CAT_COLORS = [
  "#4ade80",
  "#60a5fa",
  "#fbbf24",
  "#c084fc",
  "#f472b6",
  "#fb923c",
  "#22d3ee",
  "#f87171",
  "#a3e635",
  "#94a3b8",
];

/** The line icons a category can wear. */
const CAT_ICONS: Record<string, (p: { size?: number }) => JSX.Element> = {
  bulb: IconBulb,
  checklist: IconChecklist,
  briefcase: IconBriefcase,
  lock: IconLock,
  thought: IconThought,
  grad: IconGrad,
  book: IconBook,
  cart: IconCart,
  plane: IconPlane,
  heart: IconHeart,
  home: IconHome,
  coin: IconCoin,
  target: IconTarget,
  music: IconMusic,
  chef: IconChef,
  folder: IconFolder,
};

/** Categories saved before icons existed: the defaults get theirs by id. */
const DEFAULT_ICON: Record<string, string> = {
  "cat-ideas": "bulb",
  "cat-todo": "checklist",
  "cat-study": "briefcase",
  "cat-vault": "lock",
  "cat-thoughts": "thought",
};

/** A category's mark: its line icon, or its emoji when it has none. */
function CatIcon({ c, size = 18 }: { c?: NoteCategory; size?: number }) {
  if (!c) return null;
  const Icon = CAT_ICONS[c.icon ?? DEFAULT_ICON[c.id] ?? ""];
  return Icon ? <Icon size={size} /> : <span style={{ fontSize: size, lineHeight: 1 }}>{c.emoji}</span>;
}

const STYLES: Array<{ value: NoteStyle; label: string }> = [
  { value: "plain", label: "חלק" },
  { value: "lined", label: "שורות" },
  { value: "grid", label: "משבצות" },
  { value: "dots", label: "נקודות" },
];

/** The category a note lives in — legacy notes by kind, deleted categories to the first one. */
export function noteCat(n: Note, cats: NoteCategory[]): NoteCategory | undefined {
  const id = n.categoryId ?? legacyCategory(n);
  return cats.find((c) => c.id === id) ?? cats[0];
}

function sortedCats(cats: NoteCategory[]) {
  return [...cats].sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.createdAt - b.createdAt);
}

/** Pinned first, then most recently touched. */
function byRecent(a: Note, b: Note) {
  return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.updatedAt - a.updatedAt;
}

function noteDate(n: Note): string {
  return relativeDay(toISO(new Date(n.updatedAt)));
}

const visible = (n: Note) => n.status !== "archived";

export function NotesHome() {
  const data = useData();
  const cats = sortedCats(data.noteCategories);
  const [open, setOpen] = useState<string | null>(null); // a category id
  const [editing, setEditing] = useState<Note | "new" | null>(null);
  const [newCat, setNewCat] = useState(false);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [showArchive, setShowArchive] = useState(false);

  const notes = data.notes;
  const q = query.trim().toLowerCase();
  const found = useMemo(
    () =>
      q
        ? notes
            .filter((n) =>
              `${n.title ?? ""} ${n.body} ${(n.tags || []).join(" ")}`.toLowerCase().includes(q),
            )
            .sort(byRecent)
        : [],
    [notes, q],
  );

  const category = open ? cats.find((c) => c.id === open) : undefined;
  if (category) {
    return (
      <>
        <CategoryPage
          category={category}
          notes={notes.filter((n) => visible(n) && noteCat(n, cats)?.id === category.id).sort(byRecent)}
          onBack={() => setOpen(null)}
          onOpenNote={setEditing}
          onNew={() => setEditing("new")}
        />
        {editing && (
          <NoteEditor
            note={editing === "new" ? undefined : editing}
            defaultCategory={category.id}
            onClose={() => setEditing(null)}
          />
        )}
      </>
    );
  }

  const recent = notes.filter(visible).sort(byRecent).slice(0, 30);
  const archived = notes.filter((n) => !visible(n)).sort(byRecent);

  return (
    <div className="stack notes-home">
      <div className="notes-head">
        <h2>הפתקים שלי</h2>
        <button
          className="icon-btn ghost"
          onClick={() => {
            setSearching(!searching);
            setQuery("");
          }}
          aria-label="חיפוש בפתקים"
        >
          <IconSearch size={20} />
        </button>
      </div>

      {searching && (
        <div className="quick-add">
          <IconSearch size={18} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="חיפוש בכל הפתקים…"
            aria-label="חיפוש בפתקים"
            autoFocus
          />
        </div>
      )}

      {q ? (
        <NoteGrid notes={found} cats={cats} onOpen={setEditing} empty="לא נמצא פתק כזה." />
      ) : (
        <>
          <div className="cat-grid">
            {cats.map((c) => {
              const inCat = notes.filter((n) => visible(n) && noteCat(n, cats)?.id === c.id);
              const latest = [...inCat].sort(byRecent).slice(0, 2);
              return (
                <button
                  key={c.id}
                  className="cat-card"
                  style={{ ["--cat" as string]: c.color }}
                  onClick={() => setOpen(c.id)}
                >
                  <span className="cat-card-top">
                    <span className="cat-card-name">{c.name}</span>
                    <span className="cat-card-emoji">
                      <CatIcon c={c} size={20} />
                    </span>
                  </span>
                  {latest.length ? (
                    latest.map((n) => (
                      <span className="cat-card-line" key={n.id}>
                        {n.title || n.body}
                      </span>
                    ))
                  ) : (
                    <span className="cat-card-line faint">עוד ריק</span>
                  )}
                  <span className="cat-card-count">{inCat.length}</span>
                </button>
              );
            })}
            <button className="cat-card add" onClick={() => setNewCat(true)}>
              <IconPlus size={22} />
              <span>קטגוריה חדשה</span>
            </button>
          </div>

          <div className="notes-sub">הפתקים האחרונים</div>
          <NoteGrid
            notes={recent}
            cats={cats}
            onOpen={setEditing}
            empty="עוד אין פתקים. לוחצים על + וכותבים."
          />

          {archived.length > 0 && (
            <button className="link-btn center" onClick={() => setShowArchive(!showArchive)}>
              🗄️ ארכיון · {archived.length}
            </button>
          )}
          {showArchive && <NoteGrid notes={archived} cats={cats} onOpen={setEditing} empty="" />}
        </>
      )}

      <button className="fab" onClick={() => setEditing("new")} aria-label="פתק חדש">
        <IconPlus size={24} />
      </button>

      {editing && (
        <NoteEditor
          note={editing === "new" ? undefined : editing}
          defaultCategory={cats[0]?.id}
          onClose={() => setEditing(null)}
        />
      )}
      {newCat && <CategoryEditor onClose={() => setNewCat(false)} />}
    </div>
  );
}

/** Note cards, two columns, like a corkboard. */
function NoteGrid({
  notes,
  cats,
  onOpen,
  empty,
}: {
  notes: Note[];
  cats: NoteCategory[];
  onOpen: (n: Note) => void;
  empty: string;
}) {
  if (!notes.length) return empty ? <p className="notes-empty">{empty}</p> : null;
  return (
    <div className="note-grid">
      {notes.map((n) => {
        const c = noteCat(n, cats);
        return (
          <button
            key={n.id}
            className="note-card"
            style={{ ["--cat" as string]: c?.color ?? "#94a3b8" }}
            onClick={() => onOpen(n)}
          >
            {n.pinned && <span className="note-card-pin">📌</span>}
            {n.title && <b className="note-card-title">{n.title}</b>}
            <span className="note-card-body">{n.body}</span>
            <span className="note-card-meta">
              <span className="note-card-cat" style={{ color: c?.color }}>
                <CatIcon c={c} size={14} />
              </span>
              <span>{noteDate(n)}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function CategoryPage({
  category,
  notes,
  onBack,
  onOpenNote,
  onNew,
}: {
  category: NoteCategory;
  notes: Note[];
  onBack: () => void;
  onOpenNote: (n: Note) => void;
  onNew: () => void;
}) {
  const data = useData();
  const [edit, setEdit] = useState(false);
  return (
    <div className="stack" style={{ ["--cat" as string]: category.color }}>
      <button className="link-btn row" onClick={onBack} style={{ gap: 4 }}>
        <span style={{ display: "grid", transform: "scaleX(-1)" }}>
          <IconChevronLeft size={16} />
        </span>
        כל הפתקים
      </button>

      <div className="cat-hero">
        <span className="cat-hero-emoji">
          <CatIcon c={category} size={28} />
        </span>
        <span className="grow" style={{ minWidth: 0 }}>
          <b>{category.name}</b>
          <span className="tiny faint" style={{ display: "block" }}>
            {notes.length} פתקים · נייר {STYLES.find((s) => s.value === category.style)?.label}
          </span>
        </span>
        <button className="chip sm" onClick={() => setEdit(true)}>
          ✏️ עריכה
        </button>
      </div>

      <NoteGrid
        notes={notes}
        cats={data.noteCategories}
        onOpen={onOpenNote}
        empty="אין כאן עדיין פתקים — לוחצים על + כדי להוסיף."
      />

      <button className="fab" onClick={onNew} aria-label="פתק חדש">
        <IconPlus size={24} />
      </button>
      {edit && <CategoryEditor category={category} onClose={() => setEdit(false)} onDeleted={onBack} />}
    </div>
  );
}

/**
 * A note, on its category's paper. Saves itself on close — a note app that
 * asks "save?" loses notes.
 */
export function NoteEditor({
  note,
  defaultCategory,
  onClose,
}: {
  note?: Note;
  defaultCategory?: string;
  onClose: () => void;
}) {
  const data = useData();
  const toast = useToast();
  const cats = sortedCats(data.noteCategories);
  const live = note ? data.notes.find((n) => n.id === note.id) ?? note : undefined;
  const [title, setTitle] = useState(live?.title ?? "");
  const [body, setBody] = useState(live?.body ?? "");
  const [catId, setCatId] = useState<string | undefined>(
    live ? noteCat(live, cats)?.id : defaultCategory ?? cats[0]?.id,
  );
  const cat = cats.find((c) => c.id === catId) ?? cats[0];
  const chips = useRef<HTMLDivElement>(null);

  // The note's category may be off-screen in the chip row — bring it into view.
  useEffect(() => {
    chips.current
      ?.querySelector(".note-cat-chip.on")
      ?.scrollIntoView({ block: "nearest", inline: "center" });
  }, []);

  const save = () => {
    const t = title.trim();
    const b = body.trim();
    if (!live) {
      if (!t && !b) return;
      actions.addNote({ title: t || undefined, body: b, tags: [], categoryId: cat?.id, status: "keep" });
      toast.show("נשמר", "📝");
      return;
    }
    if (t !== (live.title ?? "") || b !== live.body || cat?.id !== noteCat(live, cats)?.id) {
      if (!t && !b) {
        actions.deleteNote(live.id);
        return;
      }
      actions.updateNote(live.id, { title: t || undefined, body: b, categoryId: cat?.id });
    }
  };

  const close = () => {
    save();
    onClose();
  };

  /** An action that leaves the editor: save what is typed first. */
  const after = (fn: () => void) => {
    save();
    fn();
    onClose();
  };

  return (
    <Sheet
      title={live ? "פתק" : "פתק חדש"}
      onClose={close}
      autoFocus={!live}
      headerAction={
        live ? (
          <button
            className={`star-btn ${live.pinned ? "on" : ""}`}
            onClick={() => actions.updateNote(live.id, { pinned: !live.pinned })}
            aria-label={live.pinned ? "ביטול הצמדה" : "הצמדה למעלה"}
          >
            <IconStar size={18} />
          </button>
        ) : undefined
      }
      footer={
        <>
          {live && (
            <ConfirmButton
              label="מחיקה"
              className="btn danger"
              onConfirm={() => {
                actions.deleteNote(live.id);
                toast.show("נמחק", "🗑️");
                onClose();
              }}
            />
          )}
          <button className="btn primary grow" onClick={close}>
            שמירה
          </button>
        </>
      }
    >
      <div className="scroll-x note-cats" ref={chips}>
        {cats.map((c) => (
          <button
            key={c.id}
            className={`note-cat-chip ${c.id === cat?.id ? "on" : ""}`}
            style={{ ["--cat" as string]: c.color }}
            onClick={() => setCatId(c.id)}
          >
            <CatIcon c={c} size={15} /> {c.name}
          </button>
        ))}
      </div>

      <div className={`note-paper paper-${cat?.style ?? "plain"}`} style={{ ["--cat" as string]: cat?.color }}>
        <input
          className="note-paper-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="כותרת"
        />
        <textarea
          className="note-paper-body"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="כותבים כאן…"
        />
      </div>

      {live && (
        <>
          <div className="express-row">
            <button className="express-btn" onClick={() => after(() => {
              express.toTask({ ...live, title: title.trim() || undefined, body: body.trim() });
              toast.show("נוספה משימה להיום", "✅");
            })}>
              <span>✅</span>משימה
            </button>
            <button className="express-btn" onClick={() => after(() => {
              const g = express.toGoal({ ...live, title: title.trim() || undefined, body: body.trim() });
              navigate(`/aspiration/${g.id}`);
            })}>
              <span>🎯</span>מטרה
            </button>
            <button className="express-btn" onClick={() => after(() => {
              express.toTrack({ ...live, title: title.trim() || undefined, body: body.trim() });
              toast.show("נוסף למעקב", "📌");
            })}>
              <span>📌</span>מעקב
            </button>
          </div>
          <button
            className="btn ghost block"
            onClick={() =>
              after(() => {
                actions.updateNote(live.id, { status: live.status === "archived" ? "keep" : "archived" });
                toast.show(live.status === "archived" ? "חזר מהארכיון" : "הועבר לארכיון", "🗄️");
              })
            }
          >
            {live.status === "archived" ? "↩️ החזרה מהארכיון" : "🗄️ לארכיון"}
          </button>
          <p className="tiny faint center">עודכן {noteDate(live)}</p>
        </>
      )}
    </Sheet>
  );
}

/** A category's name, icon, colour and paper. */
function CategoryEditor({
  category,
  onClose,
  onDeleted,
}: {
  category?: NoteCategory;
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const data = useData();
  const toast = useToast();
  const [name, setName] = useState(category?.name ?? "");
  const [icon, setIcon] = useState(
    category?.icon ?? (category ? DEFAULT_ICON[category.id] : undefined) ?? "folder",
  );
  const [color, setColor] = useState(category?.color ?? CAT_COLORS[0]);
  const [style, setStyle] = useState<NoteStyle>(category?.style ?? "plain");

  const save = () => {
    const n = name.trim();
    if (!n) return;
    if (category) actions.updateNoteCategory(category.id, { name: n, icon, color, style });
    else
      actions.addNoteCategory({
        name: n,
        emoji: "📁",
        icon,
        color,
        style,
        order: data.noteCategories.length,
      });
    toast.show(category ? "עודכן" : "נוספה קטגוריה", "🗂️");
    onClose();
  };

  return (
    <Sheet
      title={category ? "עריכת קטגוריה" : "קטגוריה חדשה"}
      onClose={onClose}
      footer={
        <>
          {category && data.noteCategories.length > 1 && (
            <ConfirmButton
              label="מחיקה"
              confirmLabel="למחוק? הפתקים יעברו"
              className="btn danger"
              onConfirm={() => {
                actions.deleteNoteCategory(category.id);
                toast.show("הקטגוריה נמחקה — הפתקים נשמרו", "🗑️");
                onClose();
                onDeleted?.();
              }}
            />
          )}
          <button className="btn primary grow" onClick={save} disabled={!name.trim()}>
            שמירה
          </button>
        </>
      }
    >
      <div className="cat-preview" style={{ ["--cat" as string]: color }}>
        <span className="cat-card-emoji">
          <CatIcon c={{ ...(category ?? { id: "", name: "", emoji: "📁", color, style, createdAt: 0 }), icon }} size={22} />
        </span>
        <b>{name.trim() || "שם הקטגוריה"}</b>
      </div>

      <Field label="שם">
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="למשל: מתכונים" />
      </Field>
      <Field label="סמל">
        <div className="icon-picks">
          {Object.entries(CAT_ICONS).map(([key, Icon]) => (
            <button
              key={key}
              className={`icon-pick ${icon === key ? "on" : ""}`}
              style={{ ["--cat" as string]: color }}
              onClick={() => setIcon(key)}
              aria-label={key}
              aria-pressed={icon === key}
            >
              <Icon size={20} />
            </button>
          ))}
        </div>
      </Field>
      <Field label="צבע">
        <ColorPicker value={color} onChange={setColor} colors={CAT_COLORS} />
      </Field>
      <Field label="סוג הנייר">
        <div className="paper-picks">
          {STYLES.map((s) => (
            <button
              key={s.value}
              className={`paper-pick paper-${s.value} ${style === s.value ? "on" : ""}`}
              style={{ ["--cat" as string]: color }}
              onClick={() => setStyle(s.value)}
              aria-pressed={style === s.value}
            >
              <span className="paper-swatch" />
              {s.label}
            </button>
          ))}
        </div>
      </Field>
    </Sheet>
  );
}
