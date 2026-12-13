import { useMemo } from "react";
import { useData, useSettings } from "../lib/store";
import { navigate } from "../lib/router";
import type { Priority } from "../lib/types";
import { journalStreak } from "../lib/selectors";
import {
  PRIORITY_COLOR,
  PRIORITY_LABEL,
  addDaysISO,
  dayShort,
  fromISO,
  startOfWeek,
  toISO,
  todayISO,
} from "../lib/util";
import { Empty, SectionTitle, Stat } from "./ui";
import { Bars, Donut, Legend, type Slice } from "./charts";
import { IconTrend } from "./icons";

const NO_AREA = "#8b93b5";

/**
 * סטטיסטיקות — everything the app already knows, drawn instead of listed.
 *
 * The home screen used to carry four bare numbers; they said very little and
 * took up the space under the missions. This is where that belongs: what is
 * still open and where it sits, and what actually got finished day by day.
 * The habit numbers live on הרגלים now, under the week they describe.
 */
export function StatsView() {
  const data = useData();
  const settings = useSettings();
  const today = todayISO();

  const s = useMemo(() => {
    const open = data.tasks.filter((t) => !t.done);
    const doneTasks = data.tasks.filter((t) => t.done);

    // ---- open missions by list ----
    const byArea = new Map<string, number>();
    for (const t of open) byArea.set(t.areaId || "", (byArea.get(t.areaId || "") || 0) + 1);
    const areaSlices: Slice[] = [...byArea.entries()]
      .map(([id, value]) => {
        const area = data.areas.find((a) => a.id === id);
        return {
          label: area?.name || "ללא רשימה",
          value,
          color: area?.color || NO_AREA,
        };
      })
      .sort((a, b) => b.value - a.value);

    // ---- open missions by priority ----
    const prioSlices: Slice[] = ([3, 2, 1] as Priority[])
      .map((p) => ({
        label: PRIORITY_LABEL[p],
        value: open.filter((t) => t.priority === p).length,
        color: PRIORITY_COLOR[p],
      }))
      .filter((x) => x.value > 0);

    // ---- finished per day, last 14 ----
    const perDay = Array.from({ length: 14 }, (_, i) => {
      const iso = addDaysISO(today, i - 13);
      const d = fromISO(iso);
      return {
        label: dayShort(d),
        value: doneTasks.filter(
          (t) => t.completedAt && toISO(new Date(t.completedAt)) === iso,
        ).length,
        hint: iso,
      };
    });

    // ---- this week ----
    const weekStartISO = toISO(startOfWeek(new Date(), settings.weekStart));
    const inWeek = (iso?: string) => !!iso && iso >= weekStartISO && iso <= today;
    const finishedThisWeek = doneTasks.filter(
      (t) => t.completedAt && inWeek(toISO(new Date(t.completedAt))),
    ).length;
    const slipped = open.filter((t) => t.dueDate && t.dueDate < today).length;
    const dueThisWeek = finishedThisWeek + slipped;

    // ---- on time: of everything ever finished with a due date ----
    const withDue = doneTasks.filter((t) => t.dueDate && t.completedAt);
    const onTime = withDue.filter(
      (t) => toISO(new Date(t.completedAt as number)) <= (t.dueDate as string),
    ).length;

    return {
      open,
      doneTasks,
      areaSlices,
      prioSlices,
      perDay,
      finishedThisWeek,
      slipped,
      weekPct: dueThisWeek ? finishedThisWeek / dueThisWeek : 0,
      onTimePct: withDue.length ? onTime / withDue.length : 0,
      withDue: withDue.length,
      openFollow: data.trackItems.filter((t) => !t.done).length,
      doneFollow: data.trackItems.filter((t) => t.done).length,
    };
  }, [data, settings, today]);

  const nothing = data.tasks.length === 0;

  if (nothing) {
    return (
      <Empty
        emoji="📊"
        title="אין עדיין מה למדוד"
        text="ברגע שיהיו משימות, כאן יופיעו הגרפים: מה פתוח ואיפה, ומה סיימת יום־יום."
      />
    );
  }

  return (
    <div className="stack">
      {/* ---- the week in one line ---- */}
      <div className="grid-3">
        <Stat value={s.finishedThisWeek} label="סיימת השבוע" />
        <Stat value={s.slipped} label="באיחור" tone={s.slipped ? "neg" : undefined} />
        <Stat value={s.open.length} label="פתוחות" />
      </div>

      {/* ---- what is open, by list ---- */}
      <SectionTitle title="🥧 מה פתוח, לפי רשימה" count={s.open.length || undefined} />
      {s.open.length === 0 ? (
        <div className="card">
          <p className="small muted center" style={{ margin: 0 }}>
            אין משימות פתוחות. מרשים.
          </p>
        </div>
      ) : (
        <div className="card chart-card">
          <Donut slices={s.areaSlices} center={s.open.length} hint="משימות פתוחות" />
          <Legend slices={s.areaSlices} />
        </div>
      )}

      {/* ---- what is open, by priority ---- */}
      {s.prioSlices.length > 0 && (
        <>
          <SectionTitle title="🎯 לפי עדיפות" />
          <div className="card chart-card">
            <Donut
              slices={s.prioSlices}
              center={s.prioSlices.find((x) => x.label === PRIORITY_LABEL[3])?.value ?? 0}
              hint="בעדיפות גבוהה"
            />
            <Legend slices={s.prioSlices} />
          </div>
        </>
      )}

      {/* ---- what actually got done ---- */}
      <SectionTitle title="✅ מה סיימת בשבועיים האחרונים" />
      <div className="card">
        <Bars data={s.perDay} color="var(--good)" />
        <p className="tiny faint center" style={{ marginTop: 8 }}>
          {s.perDay.reduce((n, d) => n + d.value, 0)} משימות ב־14 הימים האחרונים
        </p>
      </div>

      {/* ---- the totals ---- */}
      <SectionTitle title="📈 בסך הכול" />
      <div className="grid-3">
        <Stat value={s.doneTasks.length} label="משימות שסיימת" />
        <Stat
          value={s.withDue ? `${Math.round(s.onTimePct * 100)}%` : "—"}
          label="בזמן, מתוך אלה עם תאריך"
        />
        <Stat value={journalStreak(data)} label="ימים ברצף ביומן" />
      </div>
      {(s.openFollow > 0 || s.doneFollow > 0) && (
        <p className="tiny faint center">
          במעקב: {s.openFollow} פתוחים, {s.doneFollow} שכבר טופלו.
        </p>
      )}

      <button className="btn ghost block" onClick={() => navigate("/review")}>
        <IconTrend size={18} /> סיכום השבוע שהיה
      </button>
    </div>
  );
}
