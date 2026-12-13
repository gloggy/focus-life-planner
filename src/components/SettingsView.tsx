import { useRef, useState } from "react";
import { actions, useData, useSettings } from "../lib/store";
import type { ThemeMode } from "../lib/types";
import {
  applyReminders,
  notificationsSupported,
  permissionState,
  requestPermission,
  sendTestNotification,
} from "../lib/notifications";
import { navigate } from "../lib/router";
import { useInstall } from "../lib/useInstall";
import { relativeDay, toISO, todayISO } from "../lib/util";
import {
  ConfirmButton,
  Field,
  SectionTitle,
  Segmented,
  Switch,
  useToast,
} from "./ui";
import { IconBell, IconDownload, IconShare, IconUpload } from "./icons";
import { CloudBackupCard } from "./CloudBackup";
import { DigestSettings } from "./Digest";
import { GoogleCalendarSettings } from "./GoogleCal";
import { disconnectCloud } from "../lib/cloud";

/** What this app keeps in this browser's storage, in KB. */
function storageSize(): string {
  let bytes = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith("maslul.")) bytes += (k.length + (localStorage.getItem(k)?.length ?? 0)) * 2;
    }
  } catch {
    return "לא ידוע";
  }
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function SettingsView() {
  const data = useData();
  const settings = useSettings();
  const toast = useToast();
  const install = useInstall();
  const fileRef = useRef<HTMLInputElement>(null);
  const [perm, setPerm] = useState(permissionState());
  /** Merging is the safe default; replacing is the restore-a-backup case. */
  const [mergeMode, setMergeMode] = useState(true);

  const counts = [
    { label: "משימות", n: data.tasks.length },
    { label: "פגישות", n: data.meetings.length },
    { label: "שיעורים", n: data.classes.length },
    { label: "ציטוטים", n: data.quotes.length },
    { label: "רעיונות", n: data.notes.length },
    { label: "רשומות ביומן", n: data.journal.length },
    { label: "מטרות", n: data.goals.length },
    { label: "הרגלים", n: data.habits.length },
  ];

  const backupFile = () =>
    new File([actions.exportJSON()], `maslul-backup-${todayISO()}.json`, {
      type: "application/json",
    });

  const exportBackup = () => {
    const url = URL.createObjectURL(backupFile());
    const a = document.createElement("a");
    a.href = url;
    a.download = `maslul-backup-${todayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    actions.setSetting("lastBackupAt", Date.now());
    toast.show("קובץ הגיבוי ירד", "💾");
  };

  /**
   * The phone's own share sheet: Drive, WhatsApp, mail, another device. A
   * backup that has to be found in the Downloads folder is a backup nobody
   * makes twice.
   */
  const shareBackup = async () => {
    const file = backupFile();
    const canShareFile =
      typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });
    if (!canShareFile) {
      exportBackup();
      return;
    }
    try {
      await navigator.share({ files: [file], title: "גיבוי פוקוס" });
      actions.setSetting("lastBackupAt", Date.now());
      toast.show("הגיבוי נשלח", "📤");
    } catch {
      /* the user closed the share sheet — nothing to report */
    }
  };

  const importBackup = async (file: File) => {
    const text = await file.text();
    const ok = mergeMode ? actions.mergeJSON(text) : actions.importJSON(text);
    if (ok) toast.show(mergeMode ? "הנתונים מוזגו" : "הנתונים יובאו", "✅");
    else toast.show("הקובץ לא תקין", "⚠️");
  };

  return (
    <div className="stack">
      <SectionTitle title="תצוגה" />
      <div className="card stack">
        <Field label="ערכת נושא">
          <Segmented
            value={settings.theme}
            onChange={(v: ThemeMode) => actions.setSetting("theme", v)}
            options={[
              { value: "dark", label: "כהה" },
              { value: "light", label: "בהיר" },
              { value: "system", label: "לפי המכשיר" },
            ]}
          />
        </Field>
      </div>

      <SectionTitle title="לו״ז" />
      <div className="card stack">
        <Switch
          checked={settings.showHolidays !== false}
          onChange={(v) => actions.setSetting("showHolidays", v)}
          label="חגים ומועדים"
          hint="ראש השנה, פסח, צומות וימי זיכרון — מסומנים בלו״ז ביום שלהם"
        />
        <Switch
          checked={!settings.hideClasses}
          onChange={(v) => actions.setSetting("hideClasses", !v)}
          label="שיעורי מערכת השעות"
          hint="מופיעים ביום של היום בלו״ז — כבו כדי להסתיר אותם"
        />
        <button className="btn ghost block" onClick={() => navigate("/birthdays")}>
          🎂 ימי הולדת
        </button>
      </div>

      <SectionTitle title="התראות" />
      <div className="card stack">
        {!notificationsSupported() ? (
          <p className="small muted">הדפדפן הזה לא תומך בהתראות.</p>
        ) : perm === "granted" ? (
          <>
            {/* Saying yes to the browser prompt should not be a one-way door:
                this switch withdraws everything already handed to the OS. */}
            <Segmented
              value={settings.remindersEnabled ? "on" : "off"}
              onChange={(v) => {
                const on = v === "on";
                actions.setSetting("remindersEnabled", on);
                void applyReminders();
                toast.show(on ? "התזכורות הופעלו" : "התזכורות בוטלו", on ? "🔔" : "🔕");
              }}
              options={[
                { value: "on", label: "תזכורות פעילות" },
                { value: "off", label: "מבוטלות" },
              ]}
            />
            <p className="small muted">
              {settings.remindersEnabled
                ? "תזכורות ישלחו לפי מה שהגדרת במשימות ובפגישות."
                : "לא ישלחו תזכורות. כל מה שכבר נקבע בוטל — אפשר להחזיר בכל רגע."}
            </p>
            {settings.remindersEnabled && (
              <button className="btn ghost block" onClick={() => void sendTestNotification()}>
                <IconBell size={18} /> שליחת התראת בדיקה
              </button>
            )}
          </>
        ) : perm === "denied" ? (
          <p className="small muted">
            ההתראות חסומות. אפשר לאשר אותן מהגדרות הדפדפן עבור האתר הזה.
          </p>
        ) : (
          <button
            className="btn primary block"
            onClick={async () => {
              const res = await requestPermission();
              setPerm(res);
              if (res === "granted") toast.show("ההתראות הופעלו", "🔔");
            }}
          >
            <IconBell size={18} /> הפעלת תזכורות
          </button>
        )}
        <p className="tiny faint">
          באייפון ההתראות עובדות רק אחרי התקנת האפליקציה למסך הבית, וכשהמכשיר פתח את
          האפליקציה לאחרונה. באנדרואיד הן נשלחות גם כשהאפליקציה סגורה.
        </p>
      </div>

      {!install.isInstalled && (
        <>
          <SectionTitle title="התקנה בטלפון" />
          <div className="card stack">
            {install.canInstall ? (
              <button className="btn primary block" onClick={() => void install.promptInstall()}>
                התקנת האפליקציה
              </button>
            ) : install.isIOS ? (
              <p className="small muted">
                באייפון: בתפריט <b>שיתוף</b> בספארי בוחרים <b>הוספה למסך הבית</b>.
              </p>
            ) : (
              <p className="small muted">
                בכרום: תפריט הדפדפן ← <b>התקנת אפליקציה</b>. אחרי ההתקנה האפליקציה נפתחת
                כמו אפליקציה רגילה, גם בלי אינטרנט.
              </p>
            )}
          </div>
        </>
      )}

      <CloudBackupCard />

      <DigestSettings />

      <GoogleCalendarSettings />

      <SectionTitle title="הנתונים שלי" />
      <div className="card stack">
        <div className="row wrap" style={{ gap: 6 }}>
          {counts.map((c) => (
            <span className="tag" key={c.label}>
              {c.label}: {c.n}
            </span>
          ))}
        </div>
        <p className="small">💾 תופס במכשיר: <b>{storageSize()}</b> (מתוך כ־5MB שהדפדפן נותן)</p>
        <p className="tiny faint">
          הנתונים נשמרים במכשיר הזה, בזיכרון של האפליקציה בדפדפן. רק דוח הבוקר, הזיכרון של
          הסוכן והלוח האקדמי נשמרים גם בשרת — מוצפנים, ורק עם הקוד שלך. גיבוי קובץ מאפשר
          להעביר הכול למכשיר אחר.
        </p>
        <button className="btn primary block" onClick={() => void shareBackup()}>
          <IconShare size={18} /> שיתוף הגיבוי
        </button>
        <div className="row" style={{ gap: 10 }}>
          <button className="btn ghost grow" onClick={exportBackup}>
            <IconDownload size={18} /> שמירת קובץ
          </button>
          <button className="btn ghost grow" onClick={() => fileRef.current?.click()}>
            <IconUpload size={18} /> ייבוא
          </button>
        </div>

        {/* Two devices, one dataset: merging keeps both sides. Replacing is the
            "restore this backup" case and is destructive on purpose. */}
        <Field label="ייבוא מקובץ" hint={mergeMode
          ? "מוסיף את מה שחסר ומעדכן את מה שהשתנה — שום דבר לא נמחק."
          : "מוחק את כל מה שיש כאן ומחליף בקובץ."}>
          <Segmented
            value={mergeMode ? "merge" : "replace"}
            onChange={(v) => setMergeMode(v === "merge")}
            options={[
              { value: "merge", label: "מיזוג" },
              { value: "replace", label: "החלפה" },
            ]}
          />
        </Field>

        <p className="tiny faint">
          {settings.lastBackupAt
            ? `הגיבוי האחרון: ${relativeDay(toISO(new Date(settings.lastBackupAt)))}`
            : "עוד לא גיבית. שווה לעשות את זה עכשיו."}
        </p>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          style={{ display: "none" }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void importBackup(f);
            e.target.value = "";
          }}
        />
      </div>

      <SectionTitle title="אזור מסוכן" />
      <div className="card stack">
        <p className="small muted">
          מחיקת כל הנתונים מהמכשיר. הפעולה אינה הפיכה — כדאי לייצא גיבוי קודם.
        </p>
        <ConfirmButton
          label="מחיקת כל הנתונים"
          confirmLabel="בטוח? לחיצה נוספת תמחק הכול"
          className="btn danger block"
          onConfirm={() => {
            // Otherwise the next sync would bring everything straight back.
            disconnectCloud();
            actions.eraseAll();
            toast.show("הנתונים נמחקו", "🗑️");
          }}
        />
      </div>

      <button
        className="btn ghost block"
        onClick={() => {
          actions.setSetting("onboarded", false);
          navigate("/");
        }}
      >
        👋 הצגת המדריך מההתחלה
      </button>

      <p className="tiny faint center" style={{ marginTop: 6 }}>
        פוקוס · גרסה 1.0 · נבנה עבורך
      </p>
    </div>
  );
}

/** Small settings toggle reused elsewhere. */
export { Switch };
