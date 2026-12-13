import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type React from "react";
import { createPortal } from "react-dom";
import { actions } from "../lib/store";
import { navigate } from "../lib/router";

interface Step {
  /** The screen to open for this step. */
  route?: string;
  /** What to point at. None = a card in the middle of the screen. */
  find?: () => Element | null;
  emoji: string;
  title: string;
  text: string;
}

const $ = (sel: string) => document.querySelector(sel);
/** An element of `sel` whose text contains `text`. */
const withText = (sel: string, text: string) => () =>
  Array.from(document.querySelectorAll(sel)).find((e) => e.textContent?.includes(text)) ?? null;
/** The quick-add box whose input placeholder contains `text`. */
const inputBox = (text: string) => () =>
  Array.from(document.querySelectorAll(".pane-scroll .quick-add")).find((e) =>
    e.querySelector("input")?.getAttribute("placeholder")?.includes(text),
  ) ?? null;

/**
 * The tour walks through the app itself: every step opens the real screen,
 * dims the rest, and points at the actual button or area it is talking about,
 * with the explanation right beside it. Written in the plural so it speaks to
 * anyone. Tapping the lit-up spot also moves on.
 */
const STEPS: Step[] = [
  {
    route: "/",
    emoji: "👋",
    title: "ברוכים הבאים לפוקוס",
    text: "משימות, לו״ז, הרגלים ויומן — במקום אחד, ושמור על הטלפון שלכם. בואו נעשה סיבוב קצר על האפליקציה עצמה.",
  },
  {
    route: "/",
    find: () => $(".pane-scroll .quick-add"),
    emoji: "✍️",
    title: "משימה חדשה — שורה אחת",
    text: "כותבים כאן מה צריך לעשות ולוחצים +. ״היום״ מתחלף ל״מחר״ כשמתכננים קדימה.",
  },
  {
    route: "/",
    find: withText(".pane-scroll .section-title", "היום"),
    emoji: "✅",
    title: "המשימות של היום",
    text: "כאן מופיע מה שצריך לעשות היום. ✓ מסמן שסיימתם, ⠿ גורר ומסדר לפי חשיבות, והקשה על משימה פותחת אותה.",
  },
  {
    route: "/",
    find: withText(".pane-scroll .collapsible", "רשימת המשימות"),
    emoji: "🗂️",
    title: "משימות לפי נושא",
    text: "כל המשימות, מסודרות לפי נושאים — לימודים, עבודה, כושר… הקשה על ריבוע פותחת את הרשימה.",
  },
  {
    route: "/",
    find: inputBox("לעקוב"),
    emoji: "📌",
    title: "מעקב",
    text: "דברים שלא רוצים לשכוח אבל אין להם תאריך — לבדוק, להחזיר, לחדש. מסודרים לפי עדיפות.",
  },
  {
    route: "/",
    find: () => $(".bottom-nav"),
    emoji: "🧭",
    title: "מעבר בין המסכים",
    text: "חמשת המסכים הראשיים. אפשר גם פשוט להחליק ימינה ושמאלה.",
  },
  {
    route: "/schedule",
    find: () => $(".pane-scroll .scope-switch"),
    emoji: "🗓️",
    title: "לו״ז — שבוע וחודש",
    text: "מחליפים תצוגה כאן: השבוע הקרוב, או כל החודש במבט אחד.",
  },
  {
    route: "/schedule",
    find: () => $(".pane-scroll .week-strip"),
    emoji: "📅",
    title: "ימי השבוע",
    text: "הקשה על יום פותחת אותו. חגים וימי הולדת מסומנים כאן לבד.",
  },
  {
    route: "/schedule",
    find: () => $(".pane-scroll .fab"),
    emoji: "➕",
    title: "אירוע חדש",
    text: "הכפתור הזה מוסיף אירוע — פגישה, ארוחה, מבחן. בכל מסך הוא מוסיף את מה ששייך לו.",
  },
  {
    route: "/habits",
    find: () => $(".pane-scroll .tier-grid"),
    emoji: "🔥",
    title: "הרגלים — לחיצה אחת",
    text: "לוחצים על הרגל כדי לסמן שעשיתם אותו היום. הרגל עם יעד (כמו כוסות מים) מתמלא בכל לחיצה.",
  },
  {
    route: "/habits",
    find: () => $(".pane-scroll .basic-rings"),
    emoji: "⭕",
    title: "איך הולך",
    text: "כמה מההרגלים הבסיסיים סימנתם היום, וכמה מכל השבוע.",
  },
  {
    route: "/thoughts?tab=notes",
    find: () => $(".pane-scroll .cat-grid"),
    emoji: "🗂️",
    title: "פתקים",
    text: "כל פתק בקטגוריה משלו — עם צבע, סמל וסוג נייר. לוחצים על + וכותבים; הפתק נשמר לבד.",
  },
  {
    route: "/thoughts?tab=journal",
    find: () => $(".pane-scroll .mood-row"),
    emoji: "🙂",
    title: "איך היה היום?",
    text: "מצב רוח בלחיצה אחת — גם בימים הקשים, זה לוקח שנייה.",
  },
  {
    route: "/thoughts?tab=journal",
    find: () => $(".pane-scroll .nb-book"),
    emoji: "📔",
    title: "היומן — מחברת אמיתית",
    text: "מקישים על הדף וכותבים. גוררים את הדף כדי לדפדף, והכפתורים למעלה קופצים להיום או לכל תאריך.",
  },
  {
    route: "/",
    find: () => $('button[aria-label="תפריט"]'),
    emoji: "☰",
    title: "כל השאר",
    text: "כאן: ימי הולדת, סטטיסטיקות, עריכת הרשימות, ציטוטים והגדרות.",
  },
  {
    route: "/",
    emoji: "✨",
    title: "זהו, אפשר להתחיל",
    text: "שלושה דברים שכדאי לעשות בהגדרות: להוסיף את האפליקציה למסך הבית, להפעיל התראות, ולהפעיל גיבוי אוטומטי.",
  },
];

const PAD = 6;

export function Onboarding() {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [ready, setReady] = useState(false);
  const target = useRef<Element | null>(null);
  const step = STEPS[i];
  const last = i === STEPS.length - 1;

  const finish = () => {
    actions.setSetting("onboarded", true);
    navigate("/");
  };
  const next = () => (last ? finish() : setI((n) => n + 1));
  const prev = () => setI((n) => Math.max(0, n - 1));

  // Open the step's screen, wait for its element, bring it into view.
  useEffect(() => {
    setReady(false);
    setRect(null);
    target.current = null;
    if (step.route && `#${step.route}` !== window.location.hash) navigate(step.route);
    if (!step.find) {
      setReady(true);
      return;
    }
    let tries = 0;
    let timer = 0;
    const look = () => {
      const el = step.find?.();
      if (el) {
        target.current = el;
        el.scrollIntoView({ block: "center", behavior: "smooth" });
        timer = window.setTimeout(() => {
          setRect(el.getBoundingClientRect());
          setReady(true);
        }, 380);
      } else if (tries++ < 30) {
        timer = window.setTimeout(look, 100);
      } else {
        setReady(true); // not on screen — show the card on its own
      }
    };
    timer = window.setTimeout(look, 120);
    return () => window.clearTimeout(timer);
  }, [i]); // eslint-disable-line react-hooks/exhaustive-deps

  // Follow the element if the screen scrolls or resizes under it.
  useLayoutEffect(() => {
    const update = () => {
      if (target.current) setRect(target.current.getBoundingClientRect());
    };
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, []);

  // Where the card goes: under the spot, over it, or pinned to the bottom when
  // the spot is too tall for either (the notebook).
  const vh = window.innerHeight;
  const cardH = 210;
  let cardStyle: React.CSSProperties = {};
  let arrow: "up" | "down" | null = null;
  if (rect) {
    if (vh - rect.bottom - PAD > cardH + 16) {
      cardStyle = { top: rect.bottom + PAD + 14 };
      arrow = "up";
    } else if (rect.top - PAD > cardH + 16) {
      cardStyle = { bottom: vh - rect.top + PAD + 14 };
      arrow = "down";
    } else {
      cardStyle = { bottom: 18 };
    }
  }
  // The card is centred with a 440px cap; the arrow is placed relative to it.
  const cardLeft = Math.max(14, (window.innerWidth - 440) / 2);
  const cardRight = window.innerWidth - cardLeft;
  const arrowX = rect
    ? Math.min(Math.max(rect.left + rect.width / 2, cardLeft + 28), cardRight - 28) - cardLeft
    : 0;

  const onBackdrop = (e: React.MouseEvent) => {
    if (!rect) return;
    const { clientX: x, clientY: y } = e;
    const inside =
      x >= rect.left - PAD && x <= rect.right + PAD && y >= rect.top - PAD && y <= rect.bottom + PAD;
    if (inside) next(); // tapping the lit-up spot moves on
  };

  return createPortal(
    <div className="tour" role="dialog" aria-modal="true" aria-label="סיור באפליקציה">
      <div className={`tour-backdrop ${rect ? "clear" : ""}`} onClick={onBackdrop} />
      {rect && (
        <div
          className="tour-spot"
          style={{
            left: rect.left - PAD,
            top: rect.top - PAD,
            width: rect.width + PAD * 2,
            height: rect.height + PAD * 2,
          }}
        />
      )}

      {ready && (
        <div
          className={`tour-card ${rect ? "" : "center"}`}
          style={cardStyle}
          key={i}
        >
          {arrow && (
            <span
              className={`tour-arrow ${arrow}`}
              style={{ left: arrowX - 9 }}
              aria-hidden="true"
            />
          )}
          <div className="tour-head">
            <span className="tour-emoji">{step.emoji}</span>
            <span className="tour-count">
              {i + 1}/{STEPS.length}
            </span>
            <button className="tour-skip" onClick={finish}>
              דלג
            </button>
          </div>
          <h3 className="tour-title">{step.title}</h3>
          <p className="tour-text">{step.text}</p>
          <div className="tour-bar">
            <span style={{ width: `${((i + 1) / STEPS.length) * 100}%` }} />
          </div>
          <div className="tour-actions">
            {i > 0 && (
              <button className="btn ghost" onClick={prev}>
                הקודם
              </button>
            )}
            <button className="btn primary grow" onClick={next}>
              {last ? "יאללה, מתחילים" : i === 0 ? "בואו נתחיל" : "הבא"}
            </button>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
