import { useEffect, useState, useSyncExternalStore } from "react";
import {
  cloudAvailable,
  cloudStatus,
  connectCloud,
  disconnectCloud,
  newCode,
  onCloudChange,
  syncNow,
} from "../lib/cloud";
import { relativeDay, toISO } from "../lib/util";
import { Sheet } from "./Sheet";
import { ConfirmButton, SectionTitle, useToast } from "./ui";

function useCloud() {
  return useSyncExternalStore(onCloudChange, cloudStatus, cloudStatus);
}

function ago(at?: number): string {
  if (!at) return "עוד לא";
  const min = Math.round((Date.now() - at) / 60_000);
  if (min < 1) return "עכשיו";
  if (min < 60) return `לפני ${min} דק׳`;
  return relativeDay(toISO(new Date(at)));
}

/**
 * ☁️ גיבוי אוטומטי — replaces "send yourself the file every week". Shown only
 * when the server has its storage connected.
 */
export function CloudBackupCard() {
  const toast = useToast();
  const cloud = useCloud();
  const [available, setAvailable] = useState<boolean | null>(null);
  const [showCode, setShowCode] = useState<string | null>(null);
  const [enterCode, setEnterCode] = useState(false);

  useEffect(() => {
    void cloudAvailable().then(setAvailable);
  }, []);

  if (!available) return null;

  return (
    <>
      <SectionTitle title="☁️ גיבוי אוטומטי" />
      <div className="card stack">
        {cloud ? (
          <>
            <div className="cloud-state">
              <span className={`cloud-dot ${cloud.error ? "bad" : cloud.syncing ? "busy" : "ok"}`} />
              <span className="grow" style={{ minWidth: 0 }}>
                <b>
                  {cloud.error
                    ? "הגיבוי נתקע"
                    : cloud.syncing
                      ? "מגבה עכשיו…"
                      : "מגובה אוטומטית"}
                </b>
                <span className="tiny faint" style={{ display: "block" }}>
                  {cloud.error ?? `גיבוי אחרון: ${ago(cloud.lastSync)} · כל שינוי נשמר לבד`}
                </span>
              </span>
            </div>
            <div className="row" style={{ gap: 8 }}>
              <button
                className="btn ghost grow"
                onClick={() =>
                  syncNow()
                    .then(() => toast.show("מגובה ומסונכרן", "☁️"))
                    .catch((e) => toast.show(e.message, "⚠️"))
                }
                disabled={cloud.syncing}
              >
                🔄 עכשיו
              </button>
              <button className="btn ghost grow" onClick={() => setShowCode(cloud.code)}>
                🔑 הקוד שלי
              </button>
            </div>
            <ConfirmButton
              label="כיבוי הגיבוי במכשיר הזה"
              confirmLabel="בטוח? הגיבוי בענן נשאר, רק המכשיר מתנתק"
              className="btn ghost block"
              onConfirm={() => {
                disconnectCloud();
                toast.show("הגיבוי האוטומטי כובה", "☁️");
              }}
            />
          </>
        ) : (
          <>
            <p className="small muted" style={{ margin: 0 }}>
              במקום לשלוח לעצמך קובץ: מפעילים פעם אחת, וכל שינוי נשמר מוצפן בענן לבד. בטלפון
              חדש מקלידים את הקוד — והכול חוזר, ומתעדכן בין המכשירים.
            </p>
            <button className="btn primary block" onClick={() => setShowCode(newCode())}>
              ☁️ הפעלת גיבוי אוטומטי
            </button>
            <button className="btn ghost block" onClick={() => setEnterCode(true)}>
              🔑 יש לי קוד ממכשיר אחר
            </button>
          </>
        )}
      </div>

      {showCode && (
        <CodeSheet
          code={showCode}
          isNew={!cloud}
          onClose={() => setShowCode(null)}
          onConfirm={async () => {
            try {
              await connectCloud(showCode);
              toast.show("הגיבוי האוטומטי פועל", "☁️");
              setShowCode(null);
            } catch (e) {
              toast.show(e instanceof Error ? e.message : "משהו השתבש", "⚠️");
            }
          }}
        />
      )}
      {enterCode && <EnterCodeSheet onClose={() => setEnterCode(false)} />}
    </>
  );
}

/** The code, big — with the one instruction that matters: keep it. */
function CodeSheet({
  code,
  isNew,
  onClose,
  onConfirm,
}: {
  code: string;
  isNew: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const canShare = typeof navigator.share === "function";
  const text = `קוד הגיבוי שלי לאפליקציית פוקוס:\n${code}`;

  return (
    <Sheet
      title={isNew ? "הקוד שלך לגיבוי" : "הקוד שלי"}
      onClose={onClose}
      footer={
        isNew ? (
          <button
            className="btn primary grow"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void Promise.resolve(onConfirm()).finally(() => setBusy(false));
            }}
          >
            {busy ? "מפעיל…" : "שמרתי — הפעלה"}
          </button>
        ) : (
          <button className="btn primary grow" onClick={onClose}>
            סגירה
          </button>
        )
      }
    >
      <div className="cloud-code" dir="ltr">
        {code}
      </div>
      <div className="row" style={{ gap: 8 }}>
        <button
          className="btn ghost grow"
          onClick={() =>
            navigator.clipboard
              .writeText(code)
              .then(() => toast.show("הקוד הועתק", "📋"))
              .catch(() => toast.show("ההעתקה לא הצליחה", "⚠️"))
          }
        >
          📋 העתקה
        </button>
        {canShare && (
          <button
            className="btn ghost grow"
            onClick={() => void navigator.share({ text }).catch(() => {})}
          >
            ↗️ שליחה לעצמי
          </button>
        )}
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        זה המפתח של הגיבוי. כדאי לשמור אותו במקום בטוח — למשל לשלוח אותו לעצמכם בוואטסאפ. בטלפון חדש
        מקלידים אותו ב״יש לי קוד ממכשיר אחר״.
      </p>
      <p className="tiny faint" style={{ margin: 0 }}>
        🔒 הנתונים מוצפנים בטלפון לפני שהם יוצאים ממנו, בעזרת הקוד. בלי הקוד אף אחד לא יכול
        לקרוא אותם — וגם לא לשחזר אותם, אז חשוב לשמור עליו.
      </p>
    </Sheet>
  );
}

function EnterCodeSheet({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const ok = code.replace(/[^0-9a-z]/gi, "").length === 20;

  return (
    <Sheet
      title="חיבור לגיבוי קיים"
      onClose={onClose}
      footer={
        <button
          className="btn primary grow"
          disabled={!ok || busy}
          onClick={async () => {
            setBusy(true);
            try {
              await connectCloud(code, { mustExist: true });
              toast.show("הנתונים חזרו והגיבוי פועל", "☁️");
              onClose();
            } catch (e) {
              toast.show(e instanceof Error ? e.message : "משהו השתבש", "⚠️");
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "מתחבר…" : "חיבור ושחזור"}
        </button>
      }
    >
      <p className="small muted" style={{ margin: 0 }}>
        מקלידים את קוד הגיבוי מהמכשיר השני. מה שבגיבוי יתווסף למה שיש כאן — שום דבר לא נמחק.
      </p>
      <input
        className="input cloud-input"
        dir="ltr"
        value={code}
        onChange={(e) => setCode(e.target.value.toUpperCase())}
        placeholder="XXXX-XXXX-XXXX-XXXX-XXXX"
        autoCapitalize="characters"
        autoComplete="off"
        spellCheck={false}
      />
    </Sheet>
  );
}
