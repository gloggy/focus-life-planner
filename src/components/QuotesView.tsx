import { useMemo, useState } from "react";
import { actions, useData } from "../lib/store";
import { defaultQuotes } from "../lib/seed";
import { quoteTone } from "../lib/selectors";
import type { Quote } from "../lib/types";
import { seededIndex, todayISO } from "../lib/util";
import { Sheet } from "./Sheet";
import { ConfirmButton, Empty, Field, SectionTitle, SwipeTabs, useToast } from "./ui";
import {
  IconEdit,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconShare,
  IconStar,
  IconTrash,
} from "./icons";

/** ציטוטים — the user's own collection; feeds the home screen's daily quote. */
/** The two headline collections; everything else stays a free tag. */
const MAIN_TAGS = ["השראה", "מוסר"];
type Category = "all" | "השראה" | "מוסר" | "fav";

export function QuotesView() {
  const data = useData();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<Category>("all");
  const [tag, setTag] = useState<string>("all");
  const [editing, setEditing] = useState<Quote | null>(null);
  const [adding, setAdding] = useState(false);
  const [library, setLibrary] = useState(false);
  const [shuffle, setShuffle] = useState(0);
  // Delete mode: tap cards to pick, then remove them all in one go.
  const [deleteMode, setDeleteMode] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const toast = useToast();

  const leaveDeleteMode = () => {
    setDeleteMode(false);
    setPicked([]);
  };

  const togglePicked = (id: string) =>
    setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  const deletePicked = () => {
    const n = picked.length;
    picked.forEach((id) => actions.deleteQuote(id));
    toast.show(n === 1 ? "הציטוט נמחק" : `${n} ציטוטים נמחקו`, "🗑️");
    leaveDeleteMode();
  };

  // Classics the user does not have (compared by text, so deleting one keeps
  // it out of the way until they deliberately re-add it from the library).
  const missingSeeds = useMemo(() => {
    const have = new Set(data.quotes.map((q) => q.text.trim()));
    return defaultQuotes().filter((q) => !have.has(q.text.trim()));
  }, [data.quotes]);

  // Tags beyond השראה/מוסר — those two get their own tabs.
  const tags = useMemo(() => {
    const set = new Set<string>();
    data.quotes.forEach((q) => q.tags.forEach((t) => set.add(t)));
    return [...set].filter((t) => !MAIN_TAGS.includes(t)).sort();
  }, [data.quotes]);

  const countFor = (t: string) => data.quotes.filter((q) => q.tags.includes(t)).length;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.quotes
      .filter((item) => {
        if (category === "fav" && !item.favorite) return false;
        if ((category === "השראה" || category === "מוסר") && !item.tags.includes(category))
          return false;
        if (tag !== "all" && !item.tags.includes(tag)) return false;
        if (!q) return true;
        return (
          item.text.toLowerCase().includes(q) ||
          (item.author || "").toLowerCase().includes(q) ||
          (item.source || "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [data.quotes, query, tag, category]);

  const featured = useMemo(() => {
    if (!data.quotes.length) return null;
    if (shuffle > 0) return data.quotes[Math.floor(Math.random() * data.quotes.length)];
    return data.quotes[seededIndex(todayISO(), data.quotes.length)];
  }, [data.quotes, shuffle]);

  return (
    <div className="stack">
      {featured && (
        <div
          className={`quote-card ${quoteTone(featured) ? `q-${quoteTone(featured)}` : ""}`}
        >
          <span className="quote-mark" aria-hidden="true">
            &rdquo;
          </span>
          <div className="tiny" style={{ color: "var(--accent)", fontWeight: 800, marginBottom: 6 }}>
            ציטוט היום
          </div>
          <p className="quote-text">{featured.text}</p>
          <div className="row between" style={{ marginTop: 10 }}>
            <div>
              {featured.author && <div className="quote-author">— {featured.author}</div>}
              {featured.source && <div className="quote-source">{featured.source}</div>}
            </div>
            <button
              className="icon-btn ghost"
              onClick={() => setShuffle((s) => s + 1)}
              aria-label="ציטוט אחר"
            >
              <IconRefresh size={19} />
            </button>
          </div>
        </div>
      )}

      <div className="quick-add">
        <IconSearch size={18} />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="חיפוש ציטוט, אדם או מקור…"
          aria-label="חיפוש"
        />
      </div>

      <SwipeTabs
        value={category}
        onChange={(v) => {
          setCategory(v);
          setTag("all");
        }}
        options={[
          { value: "all", label: "הכול" },
          { value: "השראה", label: `השראה ${countFor("השראה") || ""}`.trim() },
          { value: "מוסר", label: `מוסר ${countFor("מוסר") || ""}`.trim() },
          { value: "fav", label: "מועדפים" },
        ]}
      >

      {tags.length > 0 && (
        <div className="scroll-x">
          <button
            className={`chip ${tag === "all" ? "on" : ""}`}
            style={{ flex: "none" }}
            onClick={() => setTag("all")}
          >
            כל התגיות
          </button>
          {tags.map((t) => (
            <button
              key={t}
              className={`chip ${tag === t ? "on" : ""}`}
              style={{ flex: "none" }}
              onClick={() => setTag(tag === t ? "all" : t)}
            >
              #{t}
            </button>
          ))}
        </div>
      )}

      <SectionTitle
        title="אוסף הציטוטים"
        count={filtered.length}
        action={
          deleteMode ? (
            <button className="link-btn" onClick={leaveDeleteMode}>
              ביטול
            </button>
          ) : (
            <div className="row" style={{ gap: 10 }}>
              {data.quotes.length > 0 && (
                <button
                  className="link-btn"
                  style={{ color: "var(--bad)" }}
                  onClick={() => setDeleteMode(true)}
                >
                  <IconTrash size={15} /> מחיקה
                </button>
              )}
              <button className="add-btn" onClick={() => setAdding(true)}>
                + ציטוט
              </button>
            </div>
          )
        }
      />

      {deleteMode && (
        <p className="tiny center" style={{ color: "var(--bad)", fontWeight: 700 }}>
          בוחרים את הציטוטים למחיקה — לחיצה על ציטוט מסמנת אותו
        </p>
      )}

      {missingSeeds.length > 0 && (
        <button className="btn ghost block sm" onClick={() => setLibrary(true)}>
          ספריית ציטוטים · {missingSeeds.length} קלאסיים להוספה
        </button>
      )}

      {filtered.length === 0 ? (
        <Empty
          emoji="💬"
          title={data.quotes.length ? "לא נמצאו ציטוטים" : "האוסף ריק"}
          text="שמור כאן משפטים שמזיזים אותך — אחד מהם יקבל את פניך בכל בוקר."
          action={
            <button className="btn primary" onClick={() => setAdding(true)}>
              הוספת ציטוט
            </button>
          }
        />
      ) : (
        <div className="stack" style={{ gap: 10 }}>
          {filtered.map((q) => (
            <QuoteCard
              key={q.id}
              quote={q}
              onEdit={() => setEditing(q)}
              deleteMode={deleteMode}
              picked={picked.includes(q.id)}
              onPick={() => togglePicked(q.id)}
            />
          ))}
        </div>
      )}

      </SwipeTabs>

      {deleteMode ? (
        <>
          {/* room so the fixed bar never covers the last card */}
          <div style={{ height: 64 }} />
          <div className="bulk-bar">
            <button className="btn ghost" onClick={leaveDeleteMode}>
              ביטול
            </button>
            <button
              className="btn danger grow"
              disabled={picked.length === 0}
              onClick={deletePicked}
            >
              {picked.length === 0
                ? "לא נבחרו ציטוטים"
                : picked.length === 1
                  ? "מחיקת ציטוט"
                : `מחיקת ${picked.length} ציטוטים`}
            </button>
          </div>
        </>
      ) : (
        <button className="fab" onClick={() => setAdding(true)} aria-label="ציטוט חדש">
          <IconPlus size={24} />
        </button>
      )}

      {(adding || editing) && (
        <QuoteEditor
          quote={editing || undefined}
          onClose={() => {
            setAdding(false);
            setEditing(null);
          }}
        />
      )}

      {library && (
        <QuoteLibrary missing={missingSeeds} onClose={() => setLibrary(false)} />
      )}
    </div>
  );
}

/** One-tap adding of the classic quotes, grouped by השראה / מוסר. */
function QuoteLibrary({ missing, onClose }: { missing: Quote[]; onClose: () => void }) {
  const toast = useToast();
  const [added, setAdded] = useState<string[]>([]);

  const add = (q: Quote) => {
    actions.addQuote({
      text: q.text,
      author: q.author,
      source: q.source,
      tags: q.tags,
      favorite: false,
    });
    setAdded((list) => [...list, q.text]);
  };

  return (
    <Sheet
      title="ספריית ציטוטים"
      onClose={onClose}
      footer={
        <button
          className="btn primary grow"
          onClick={() => {
            missing.filter((q) => !added.includes(q.text)).forEach(add);
            toast.show("כל הציטוטים נוספו לאוסף", "💬");
            onClose();
          }}
        >
          הוספת כל {missing.length} הציטוטים
        </button>
      }
    >
      <p className="small muted">
        ציטוטים קלאסיים מפרקי אבות ומהמסורת, מחולקים לשתי קטגוריות. אפשר להוסיף מה שמדבר אליכם —
        תמיד אפשר למחוק אחר כך.
      </p>

      {MAIN_TAGS.map((tag) => {
        const list = missing.filter((q) => q.tags.includes(tag));
        if (!list.length) return null;
        return (
          <Field key={tag} label={tag}>
            <div className="stack" style={{ gap: 8 }}>
              {list.map((q) => {
                const isAdded = added.includes(q.text);
                return (
                  <div className="row-item" key={q.text} style={{ opacity: isAdded ? 0.5 : 1 }}>
                    <div className="grow" style={{ minWidth: 0 }}>
                      <div className="small" style={{ fontWeight: 600, lineHeight: 1.5 }}>
                        {q.text}
                      </div>
                      <div className="row-meta">
                        {q.author && <span>— {q.author}</span>}
                        {q.source && <span>{q.source}</span>}
                      </div>
                    </div>
                    <button
                      className={`btn sm ${isAdded ? "ghost" : "primary"}`}
                      disabled={isAdded}
                      onClick={() => add(q)}
                    >
                      {isAdded ? "נוסף" : "הוספה"}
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

function QuoteCard({
  quote,
  onEdit,
  deleteMode,
  picked,
  onPick,
}: {
  quote: Quote;
  onEdit: () => void;
  deleteMode?: boolean;
  picked?: boolean;
  onPick?: () => void;
}) {
  const toast = useToast();
  const tone = quoteTone(quote);
  const toneColor =
    tone === "musar" ? "var(--good)" : tone === "inspire" ? "var(--info)" : "var(--accent)";

  const share = async () => {
    const text = `"${quote.text}"${quote.author ? ` — ${quote.author}` : ""}`;
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        toast.show("הועתק", "📋");
      }
    } catch {
      /* the user dismissed the share sheet */
    }
  };

  if (deleteMode) {
    return (
      <button
        className={`card card-btn quote-pick ${picked ? "picked" : ""}`}
        onClick={onPick}
        aria-pressed={picked}
        style={{ borderInlineStart: `3px solid ${picked ? "var(--bad)" : toneColor}` }}
      >
        <div className="row" style={{ gap: 12, alignItems: "flex-start" }}>
          <span className={`pick-box ${picked ? "on" : ""}`} aria-hidden="true">
            {picked ? "✓" : ""}
          </span>
          <div className="grow" style={{ minWidth: 0 }}>
            <p style={{ fontSize: 15.5, fontWeight: 600, lineHeight: 1.55 }}>{quote.text}</p>
            {quote.author && (
              <div className="tiny faint" style={{ marginTop: 4 }}>— {quote.author}</div>
            )}
          </div>
        </div>
      </button>
    );
  }

  return (
    <div className="card" style={{ borderInlineStart: `3px solid ${toneColor}` }}>
      <p style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.55 }}>{quote.text}</p>
      <div className="row between" style={{ marginTop: 10 }}>
        <div style={{ minWidth: 0 }}>
          {quote.author && (
            <div style={{ fontSize: 13.5, fontWeight: 700, color: toneColor }}>
              — {quote.author}
            </div>
          )}
          {quote.source && <div className="tiny faint">{quote.source}</div>}
          {quote.tags.length > 0 && (
            <div className="row wrap" style={{ gap: 5, marginTop: 6 }}>
              {quote.tags.map((t) => (
                <span
                  className="tag"
                  key={t}
                  style={
                    t === "מוסר"
                      ? { background: "rgba(52,211,153,.16)", color: "var(--good)" }
                      : t === "השראה"
                        ? { background: "rgba(96,165,250,.16)", color: "var(--info)" }
                        : undefined
                  }
                >
                  #{t}
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="row" style={{ gap: 2 }}>
          <button
            className={`icon-btn ghost ${quote.favorite ? "on" : ""}`}
            onClick={() => actions.toggleQuoteFavorite(quote.id)}
            aria-label="מועדף"
          >
            <IconStar size={18} />
          </button>
          <button className="icon-btn ghost" onClick={share} aria-label="שיתוף">
            <IconShare size={18} />
          </button>
          <button className="icon-btn ghost" onClick={onEdit} aria-label="עריכה">
            <IconEdit size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}

function QuoteEditor({ quote, onClose }: { quote?: Quote; onClose: () => void }) {
  const toast = useToast();
  const [text, setText] = useState(quote?.text ?? "");
  const [author, setAuthor] = useState(quote?.author ?? "");
  const [source, setSource] = useState(quote?.source ?? "");
  const [tags, setTags] = useState(quote?.tags.join(", ") ?? "");
  const [favorite, setFavorite] = useState(quote?.favorite ?? false);

  const tagList = tags
    .split(",")
    .map((t) => t.trim().replace(/^#/, ""))
    .filter(Boolean);

  const canSave = text.trim().length > 0;

  const save = () => {
    if (!canSave) return;
    const payload = {
      text: text.trim(),
      author: author.trim() || undefined,
      source: source.trim() || undefined,
      tags: tagList,
      favorite,
    };
    if (quote) actions.updateQuote(quote.id, payload);
    else actions.addQuote(payload);
    toast.show(quote ? "הציטוט עודכן" : "הציטוט נוסף", "💬");
    onClose();
  };

  return (
    <Sheet
      title={quote ? "עריכת ציטוט" : "ציטוט חדש"}
      onClose={onClose}
      footer={
        <>
          {quote && (
            <ConfirmButton
              label="מחיקה"
              onConfirm={() => {
                actions.deleteQuote(quote.id);
                toast.show("הציטוט נמחק", "🗑️");
                onClose();
              }}
              className="btn danger"
            />
          )}
          <button className="btn primary grow" onClick={save} disabled={!canSave}>
            {quote ? "שמירה" : "הוספה"}
          </button>
        </>
      }
    >
      <Field label="הציטוט">
        <textarea
          className="textarea"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="המשפט שמזיז אותך…"
          style={{ minHeight: 110, fontSize: 16.5 }}
        />
      </Field>

      <Field label="מי אמר את זה?" hint="אפשר להשאיר ריק">
        <input
          className="input"
          value={author}
          onChange={(e) => setAuthor(e.target.value)}
          placeholder="שם האדם"
        />
      </Field>

      <Field label="מקור" hint="ספר, נאום, פרק — מה שיעזור לזכור">
        <input
          className="input"
          value={source}
          onChange={(e) => setSource(e.target.value)}
          placeholder="לדוגמה: פרקי אבות ב׳"
        />
      </Field>

      <Field label="קטגוריה">
        <div className="row" style={{ gap: 8 }}>
          {MAIN_TAGS.map((t) => {
            const on = tagList.includes(t);
            return (
              <button
                key={t}
                className={`chip grow ${on ? "on" : ""}`}
                style={{ justifyContent: "center" }}
                onClick={() =>
                  setTags(
                    (on ? tagList.filter((x) => x !== t) : [...tagList, t]).join(", "),
                  )
                }
              >
                {t}
              </button>
            );
          })}
        </div>
      </Field>

      <Field label="תגיות נוספות" hint="מופרדות בפסיק — לדוגמה: משמעת, כסף, משפחה">
        <input
          className="input"
          value={tags}
          onChange={(e) => setTags(e.target.value)}
          placeholder="משמעת, כסף"
        />
      </Field>

      <button
        className={`chip ${favorite ? "on" : ""}`}
        onClick={() => setFavorite((v) => !v)}
        style={{ alignSelf: "flex-start" }}
      >
        <IconStar size={15} /> {favorite ? "במועדפים" : "סמן כמועדף"}
      </button>
    </Sheet>
  );
}
