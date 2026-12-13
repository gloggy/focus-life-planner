# Focus (פוקוס) — a Hebrew life-planner PWA

A personal-productivity Progressive Web App, fully in Hebrew and right-to-left:
daily and weekly tasks, a weekly schedule, goals and milestones, habits with
levels and streaks, a semester timetable, notes, a journal and a quote collection.
It works offline and installs on a phone like a native app.

**Stack:** React 18 · TypeScript · Vite 5 · Service Worker · dnd-kit · Vercel Functions + Vercel Blob

**Highlights**
- **Local-first.** All data lives in `localStorage` with a typed data model and
  defensive loading, so old or partial backups never break the app.
- **Gamified habits.** Points, levels, streaks that respect each habit's schedule,
  milestones and badges, all derived from the habit logs (`src/lib/selectors.ts`).
- **Reminders** via OS-level notification triggers, with a catch-up mechanism on iOS.
- **Zero-knowledge sync endpoints** (`api/`): a random key on the phone is both
  the address and the lock. The server derives an id and an AES-GCM key from it
  and stores only ciphertext.
- **Google Calendar both ways without OAuth:** reads calendars' secret iCal feeds
  (recurring events expanded) and publishes the app's own items as an encrypted
  iCal feed that Google can subscribe to.
- **Hebrew calendar** (holidays) and birthdays, drag-and-drop ordering, dark/light themes.

```bash
npm install
npm run dev      # http://localhost:5173
npm run check    # TypeScript
```

Optional env for the serverless functions: `BLOB_READ_WRITE_TOKEN` (Vercel Blob).
Optional `VITE_AGENT_URL` shows a link to your own scheduled agent.

---

# פוקוס — Maslul

אפליקציית ניהול עצמי אישית: ציטוט מוטיבציוני, משימות יומיות ושבועיות, פגישות, לו״ז
שבועי עם זום ליום, מטרות, הרגלים עם רמות ונקודות, אוסף ציטוטים, פתקים ויומן אישי —
לצד **תחומי חיים** שלכל אחד מהם מסך ייעודי ותוכנית אישית (כושר, לימודים, עבודה,
השקעות, מטרות).

עברית מלאה, RTL, עובדת אופליין, מותקנת לטלפון כאפליקציה (PWA).
**הנתונים נשמרים במכשיר** — אין חשבון ואין מעקב. פונקציות השרת (גיבוי, יומן גוגל) אופציונליות ושומרות רק מידע מוצפן.

---

## הרצה מקומית

```bash
npm install
npm run dev
```

פקודות נוספות:

| פקודה | מה היא עושה |
| --- | --- |
| `npm run dev` | שרת פיתוח (http://localhost:5173) |
| `npm run build` | בנייה לפרודקשן → `dist/` |
| `npm run preview` | תצוגה מקדימה של ה־build |
| `npm run check` | בדיקת טיפוסים (TypeScript) |
| `npm run icons` | יצירת האייקונים מחדש מ־SVG (sharp) |

## התקנה בטלפון

1. מעלים את תוכן `dist/` לאחסון סטטי עם **HTTPS** (Vercel / Netlify / GitHub Pages).
   HTTPS הוא תנאי להתקנה ולהתראות; `localhost` עובד גם בלי.
2. פותחים את הכתובת בטלפון:
   - **אנדרואיד (Chrome):** תפריט ← "התקנת אפליקציה".
   - **אייפון (Safari):** שיתוף ← "הוספה למסך הבית".
3. אחרי ההתקנה האפליקציה נפתחת במסך מלא ועובדת גם בלי אינטרנט.

עדכון גרסה: מעלים build חדש — ה־Service Worker מזהה, מתקין ומרענן אוטומטית.

## תזכורות

- **אנדרואיד / כרום:** תזכורות נשלחות ברמת מערכת ההפעלה (Notification Triggers) —
  עובדות גם כשהאפליקציה סגורה.
- **אייפון:** ההתראות מגיעות רק כשהאפליקציה מותקנת ונפתחה לאחרונה (מגבלת iOS).
  יש מנגנון "השלמה" שמציף תזכורות שפוספסו ב־48 השעות האחרונות בפתיחה הבאה.
- מפעילים מ**הגדרות ← תזכורות**.

## גיבוי והעברה בין מכשירים

הגדרות ← הנתונים שלי ← **ייצוא גיבוי** (קובץ JSON) / **ייבוא גיבוי**.
זו גם הדרך להעביר הכול לטלפון חדש.

---

## מבנה הקוד

```
src/
  main.tsx              נקודת כניסה + רישום Service Worker
  App.tsx               מעטפת: סרגל עליון, תפריט צד, ניווט תחתון, ניתוב
  styles.css            מערכת העיצוב (טוקנים, רכיבים, ערכות כהה/בהיר)
  sw.ts                 Service Worker (precache + לחיצה על תזכורת)
  lib/
    types.ts            מודל הנתונים (הוא גם פורמט השמירה בדיסק)
    store.ts            state + פעולות + שמירה ל-localStorage
    selectors.ts        חישובים נגזרים (מיקוד יומי, רצפים, ממוצע, תשואה…)
    util.ts             תאריכים, פורמוט עברי, צבעים, תזכורות
    router.ts           ניתוב מבוסס hash (תומך בכפתור "אחורה")
    notifications.ts    תזמון תזכורות (OS triggers + נפילה חזרה לטיימרים)
    seed.ts             נתוני התחלה (תחומים, ציטוטים, הרגלים)
  components/
    HomeView            מסך הבית: ציטוט → מיקוד+רמה → משימות היום/מחר (גרירה לסידור) → הרגלים → פתקים/יומן
    ScheduleView        לו״ז: שבועי (יום⇄שבוע) / משימות השבוע / פגישות
    AspirationsView     שאיפות (טווח קצר/ארוך) + AspirationDetail: עמוד לכל שאיפה
    InitiativesView     InitiativesSection — פרויקטים בתוך כל תחום, עם "הצעד הבא" אחד
    SortableTasks       רשימת משימות עם ידית גרירה (dnd-kit) → Task.order
    HabitRows           הרגלי הבית: 3 לכל רמה, גרירה לסידור, StepBar לגרירת כמות
    TasksView           משימות: היום / השבוע / הכול / הושלמו
    QuotesView          ציטוט היום + אוסף מחולק להשראה/מוסר + ספריית ציטוטים
    NotesView           פתקים: הוספה מהירה, תגיות, צבעים, הצמדה
    JournalView         היומן: תיעוד מה שקרה (ספר, משפחה, חברים, הישג…) + רצף ימים
    GoalsView           מטרות עם אבני דרך / אחוזים / יעד מספרי
    HabitsView          הרגלים: 3 רמות, נקודות ורמות, רצפים, שיאים ותגי הישג
    AreasView           רשת תחומי החיים + עורך תחום
    SettingsView        תצוגה, תזכורות, מטבע, גיבוי, מחיקה
    areas/              מסך לכל תחום + AreaPlan ("התוכנית שלי")
```

### נקודות שכדאי להכיר

- **תאריכים** מיוצגים כמחרוזת `YYYY-MM-DD` מקומית (`toISO`), אף פעם לא
  `toISOString()` — כדי שלא יזוז יום בגלל אזור זמן.
- **משימה חוזרת** יוצרת מופע הבא אוטומטית ברגע שמסמנים אותה כבוצעה.
- **תחום חיים** נבחר לפי `kind` — הוא שקובע איזה מסך נפתח. אפשר להוסיף תחומים
  חדשים ולבחור להם סוג מסך קיים.
- **מחירי השקעות** מוזנים ידנית במכוון: כך האפליקציה נשארת חינמית, פרטית ועובדת
  אופליין, בלי מפתח API.
- כל טעינה מ־localStorage מתבצעת הגנתית — קובץ גיבוי ישן או חלקי לא ישבור את האפליקציה.

### מנגנון ההרגלים (מה גורם להתמיד)

- שלוש רמות — **בסיסי** (10 נק׳), **מתקדם** (20), **מיוחד** (80). ככל שההרגל תובעני
  יותר כך הוא שווה יותר, וזה מה שמושך לנסות את הקשים.
- לכל רמה יש **תואר זהות** (מתחיל הדרך → מתמיד → בונה הרגלים → … → אגדה בתנועה) —
  הנקודות הן אמצעי; התואר הוא מי שאתה נהיה.
- **נקודות ורמות**: כל סימון נותן נקודות; כל רמה עולה קצת יותר מהקודמת (150, 200, 250…),
  כך שההתחלה מתגמלת מהר.
- **רצפים**: הרצף לא נשבר בימים שההרגל לא מתוזמן בהם. ציוני דרך (3, 7, 14, 21, 30, 50,
  75, 100, 150, 365) מקבלים חגיגה משלהם.
- **תגי הישג ושיאים** מחושבים כולם מהלוגים — אין מה לאבד ואין מה לזייף.
- הכול נגזר מ־`habitLogs`; הקוד ב־`lib/selectors.ts` (`totalXp`, `levelInfo`,
  `habitBestStreak`, `badges`, `perfectDays`, `weeklyConsistency`).

### הוספת תוכן קיים למשתמשים ותיקים

ההרגלים והציטוטים המומלצים נזרעים רק בהתקנה חדשה. למי שכבר יש נתונים שמורים יש
**ספריית הרגלים** ו**ספריית ציטוטים** (כפתור במסך המתאים) שמציעות רק את מה שחסר —
כך אף פעם לא נמחק או משוכפל מה שהמשתמש כבר שינה או מחק.
