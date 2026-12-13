import { useState, useSyncExternalStore } from "react";
import {
  GOOGLE_ICAL,
  addGoogleCalendar,
  calendarOf,
  disableFeed,
  enableFeed,
  feedUrl,
  gcalState,
  onGcalChange,
  pushFeed,
  refreshGoogle,
  removeGoogleCalendar,
  updateGoogleCalendar,
  type GoogleCalendar,
  type GoogleEvent,
} from "../lib/gcal";
import { PALETTE, formatDayMonth, fromISO, relativeDay } from "../lib/util";
import { Sheet } from "./Sheet";
import { ColorPicker, ConfirmButton, Field, SectionTitle, useToast } from "./ui";
import { IconPin } from "./icons";

export function useGcal() {
  return useSyncExternalStore(onGcalChange, gcalState, gcalState);
}

const DEFAULT_COLORS = ["#4285f4", "#34a853", "#f4b400", "#db4437", "#a142f4"];

/** A Google event in לו״ז — the same card as an event of ours, in its calendar's colour. */
export function GoogleRow({ event, onOpen }: { event: GoogleEvent; onOpen: (e: GoogleEvent) => void }) {
  const cal = calendarOf(event);
  return (
    <button
      className="ev-card g-card"
      onClick={() => onOpen(event)}
      style={{ ["--area" as string]: cal?.color || "#4285f4" }}
    >
      <span className="ev-time">
        {event.allDay ? (
          <b>כל היום</b>
        ) : (
          <>
            <b>{event.time}</b>
            {event.endTime && <span>{event.endTime}</span>}
          </>
        )}
      </span>
      <span className="ev-bar" aria-hidden="true" />
      <span className="ev-main">
        <span className="ev-title">{event.title}</span>
        <span className="ev-meta">
          <span className="g-badge">G</span>
          <span>{cal?.name ?? "יומן גוגל"}</span>
          {event.location && (
            <span className="row" style={{ gap: 3 }}>
              <IconPin size={12} />
              {event.location}
            </span>
          )}
        </span>
      </span>
    </button>
  );
}

/** Read-only: it belongs to Google, so editing happens there. */
export function GoogleEventSheet({ event, onClose }: { event: GoogleEvent; onClose: () => void }) {
  const cal = calendarOf(event);
  const d = fromISO(event.date);
  const when = event.allDay
    ? event.endDate
      ? `${formatDayMonth(d)} – ${formatDayMonth(fromISO(event.endDate))} · כל היום`
      : `${relativeDay(event.date)} · כל היום`
    : `${relativeDay(event.date)} · ${event.time}${event.endTime ? `–${event.endTime}` : ""}`;
  const open = `https://calendar.google.com/calendar/r/day/${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
  return (
    <Sheet
      title="אירוע מיומן גוגל"
      onClose={onClose}
      autoFocus={false}
      footer={
        <a className="btn primary block" href={open} target="_blank" rel="noreferrer">
          פתיחה ביומן גוגל
        </a>
      }
    >
      <div className="read">
        <h3 className="read-title">{event.title}</h3>
        <div className="read-meta row wrap" style={{ gap: 6 }}>
          <span className="tag" style={{ ["--area" as string]: cal?.color }}>
            <span className="g-dot" /> {cal?.name ?? "יומן גוגל"}
          </span>
          <span className="tag">{when}</span>
          {event.location && <span className="tag">📍 {event.location}</span>}
        </div>
        {event.note && <p className="read-body">{event.note}</p>}
        <p className="tiny faint">שינויים עושים ביומן גוגל — הם יופיעו כאן בפתיחה הבאה.</p>
      </div>
    </Sheet>
  );
}

// ---- הגדרות --------------------------------------------------------------------------

function ago(ms?: number): string {
  if (!ms) return "עוד לא";
  const min = Math.round((Date.now() - ms) / 60_000);
  if (min < 1) return "עכשיו";
  if (min < 60) return `לפני ${min} דק׳`;
  const h = Math.round(min / 60);
  return h < 24 ? `לפני ${h} שע׳` : `לפני ${Math.round(h / 24)} ימים`;
}

export function GoogleCalendarSettings() {
  const toast = useToast();
  const g = useGcal();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<GoogleCalendar | null>(null);

  return (
    <>
      <SectionTitle title="📅 יומן גוגל" />
      <div className="card stack">
        <p className="small muted">
          שני כיוונים, בלי להתחבר לחשבון: האירועים מגוגל מופיעים בלו״ז, והמשימות, האירועים,
          המערכת וההגשות מפוקוס מופיעים ביומן גוגל.
        </p>

        <h3 className="small" style={{ margin: 0 }}>מגוגל לפוקוס</h3>
        {g.calendars.length === 0 ? (
          <p className="tiny faint">עוד לא חובר יומן.</p>
        ) : (
          <ul className="g-list">
            {g.calendars.map((c) => (
              <li key={c.id}>
                <button className="g-cal" onClick={() => setEditing(c)}>
                  <span className="g-swatch" style={{ background: c.color }} />
                  <span className="grow">{c.name}</span>
                  {g.errors[c.id] ? (
                    <span className="tiny" style={{ color: "var(--bad)" }}>⚠️ {g.errors[c.id]}</span>
                  ) : (
                    <span className="tiny faint">
                      {g.events.filter((e) => e.calId === c.id).length} אירועים
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="row" style={{ gap: 8 }}>
          <button className="add-btn grow" onClick={() => setAdding(true)}>
            + חיבור יומן
          </button>
          {g.calendars.length > 0 && (
            <button
              className="btn ghost"
              onClick={async () => {
                const err = await refreshGoogle();
                toast.show(err ?? "עודכן", err ? "⚠️" : "📅");
              }}
            >
              🔄
            </button>
          )}
        </div>
        {g.calendars.length > 0 && (
          <p className="tiny faint">נקרא {ago(g.fetchedAt)} · מתעדכן בכל פתיחה של האפליקציה.</p>
        )}

        <h3 className="small" style={{ margin: "8px 0 0" }}>מפוקוס לגוגל</h3>
        {g.feedKey ? <FeedLinks pushedAt={g.pushedAt} /> : (
          <>
            <p className="tiny faint">
              יוצר שני יומנים שגוגל קורא מפוקוס: <b>לימודים</b> (מערכת שעות, הגשות ומבחנים, משימות
              ברשימת הלימודים) ו<b>משימות</b> (כל השאר).
            </p>
            <button
              className="btn primary block"
              onClick={async () => {
                const ok = await enableFeed();
                toast.show(ok ? "הקישורים מוכנים" : "השרת לא זמין — נסו שוב", ok ? "🔗" : "⚠️");
              }}
            >
              הפעלה
            </button>
          </>
        )}
      </div>

      {adding && <AddCalendarSheet used={g.calendars.length} onClose={() => setAdding(false)} />}
      {editing && <EditCalendarSheet cal={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function FeedLinks({ pushedAt }: { pushedAt?: number }) {
  const toast = useToast();
  const copy = async (url: string | null) => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast.show("הקישור הועתק", "📋");
    } catch {
      toast.show("לא הצלחתי להעתיק — סמנו את הקישור ידנית", "⚠️");
    }
  };
  return (
    <>
      {(["study", "life"] as const).map((cal) => (
        <div className="g-feed" key={cal}>
          <span className="small">{cal === "study" ? "🎓 פוקוס · לימודים" : "✅ פוקוס · משימות"}</span>
          <code dir="ltr">{feedUrl(cal)}</code>
          <button className="btn ghost sm" onClick={() => copy(feedUrl(cal))}>
            העתקה
          </button>
        </div>
      ))}
      <ol className="tiny muted g-steps">
        <li>במחשב, ב־calendar.google.com: ליד <b>יומנים אחרים</b> לוחצים <b>+</b> ← <b>מכתובת URL</b>.</li>
        <li>מדביקים את הקישור הראשון ← <b>הוספת יומן</b>. חוזרים על זה עם השני.</li>
        <li>גוגל מרענן יומן מכתובת בעצמו, בדרך כלל כל כמה שעות — לא מיד.</li>
      </ol>
      <p className="tiny faint">נשלח לשרת {ago(pushedAt)} · כל שינוי נשלח אוטומטית.</p>
      <div className="row" style={{ gap: 8 }}>
        <button
          className="btn ghost grow"
          onClick={async () => {
            const ok = await pushFeed();
            toast.show(ok ? "נשלח" : "השרת לא זמין", ok ? "🔗" : "⚠️");
          }}
        >
          🔄 שליחה עכשיו
        </button>
        <ConfirmButton
          label="כיבוי"
          confirmLabel="לכבות? הקישורים יתרוקנו"
          className="btn danger"
          onConfirm={disableFeed}
        />
      </div>
    </>
  );
}

function AddCalendarSheet({ used, onClose }: { used: number; onClose: () => void }) {
  const toast = useToast();
  const [name, setName] = useState(used === 0 ? "אישי" : "לימודים");
  const [url, setUrl] = useState("");
  const [color, setColor] = useState(DEFAULT_COLORS[used % DEFAULT_COLORS.length]);
  const [busy, setBusy] = useState(false);
  const clean = url.trim();
  const valid = GOOGLE_ICAL.test(clean);
  // The public address looks alike but only works for a public calendar.
  const isPublic = /\/public\/basic\.ics$/.test(clean);

  const save = async () => {
    setBusy(true);
    const err = await addGoogleCalendar({ name: name.trim() || "יומן גוגל", url: clean, color });
    setBusy(false);
    if (err) {
      toast.show(err, "⚠️");
      return;
    }
    toast.show("היומן חובר", "📅");
    onClose();
  };

  return (
    <Sheet
      title="חיבור יומן גוגל"
      onClose={onClose}
      footer={
        <button className="btn primary block" disabled={!valid || busy} onClick={save}>
          {busy ? "קורא את היומן…" : "חיבור"}
        </button>
      }
    >
      <Field label="שם">
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field
        label="הכתובת הסודית בפורמט iCal"
        hint={
          clean && !valid
            ? "זו לא כתובת iCal של יומן גוגל — היא מתחילה ב־https://calendar.google.com/calendar/ical/ ונגמרת ב־basic.ics"
            : isPublic
              ? "זו הכתובת הציבורית — היא עובדת רק ביומן ציבורי. עדיף את הכתובת הסודית."
              : undefined
        }
      >
        <input
          className="input"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://calendar.google.com/calendar/ical/…/basic.ics"
          dir="ltr"
          autoComplete="off"
          spellCheck={false}
        />
      </Field>
      <Field label="צבע בלו״ז">
        <ColorPicker value={color} onChange={setColor} colors={[...DEFAULT_COLORS, ...PALETTE.slice(0, 9)]} />
      </Field>
      <ol className="tiny muted g-steps">
        <li>במחשב, ב־calendar.google.com: ⚙️ ← <b>הגדרות</b>.</li>
        <li>בצד, תחת <b>ההגדרות של היומנים שלי</b>, בוחרים את היומן.</li>
        <li>גוללים ל<b>שילוב היומן</b> ← <b>כתובת סודית בפורמט iCal</b> ← מעתיקים.</li>
      </ol>
      <p className="tiny faint">
        הכתובת נשמרת רק בטלפון הזה (לא בגיבוי). מי שמחזיק אותה יכול לקרוא את היומן — אל תשתפו
        אותה. אפשר לאפס אותה באותו מקום בגוגל.
      </p>
    </Sheet>
  );
}

function EditCalendarSheet({ cal, onClose }: { cal: GoogleCalendar; onClose: () => void }) {
  const [name, setName] = useState(cal.name);
  const [color, setColor] = useState(cal.color);
  return (
    <Sheet
      title="יומן גוגל"
      onClose={onClose}
      footer={
        <div className="row" style={{ gap: 8 }}>
          <ConfirmButton
            label="ניתוק"
            confirmLabel="לנתק?"
            className="btn danger"
            onConfirm={() => {
              removeGoogleCalendar(cal.id);
              onClose();
            }}
          />
          <button
            className="btn primary grow"
            onClick={() => {
              updateGoogleCalendar(cal.id, { name: name.trim() || cal.name, color });
              onClose();
            }}
          >
            שמירה
          </button>
        </div>
      }
    >
      <Field label="שם">
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="צבע בלו״ז">
        <ColorPicker value={color} onChange={setColor} colors={[...DEFAULT_COLORS, ...PALETTE.slice(0, 9)]} />
      </Field>
    </Sheet>
  );
}
