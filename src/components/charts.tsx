// Small, dependency-free charts — SVG and flexbox, nothing to load, works
// offline. Shared by סטטיסטיקות and the habit history on הרגלים.

export interface Slice {
  label: string;
  value: number;
  color: string;
}

/**
 * A donut — the "עוגה" of the request, with the hole used for the total.
 * Slices are drawn as dashed circle segments, so there is no arc maths and no
 * chart library to load.
 */
export function Donut({
  slices,
  size = 148,
  thickness = 26,
  center,
  hint,
}: {
  slices: Slice[];
  size?: number;
  thickness?: number;
  center: string | number;
  hint: string;
}) {
  const total = slices.reduce((n, s) => n + s.value, 0);
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  let acc = 0;

  return (
    <div className="donut-wrap">
      <svg width={size} height={size} className="donut" role="img" aria-label={hint}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--surface-2)"
          strokeWidth={thickness}
        />
        {total > 0 &&
          slices.map((s) => {
            const len = (s.value / total) * c;
            const el = (
              <circle
                key={s.label}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={s.color}
                strokeWidth={thickness}
                strokeDasharray={`${len} ${c - len}`}
                strokeDashoffset={-acc}
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
              />
            );
            acc += len;
            return el;
          })}
      </svg>
      <div className="donut-center">
        <b>{center}</b>
        <span className="tiny faint">{hint}</span>
      </div>
    </div>
  );
}

export function Legend({ slices }: { slices: Slice[] }) {
  const total = slices.reduce((n, s) => n + s.value, 0);
  return (
    <div className="stack" style={{ gap: 7, minWidth: 0 }}>
      {slices.map((s) => (
        <div className="legend-row" key={s.label}>
          <i style={{ background: s.color }} />
          <span className="grow nowrap">{s.label}</span>
          <span className="tiny faint tabular">
            {s.value} · {total ? Math.round((s.value / total) * 100) : 0}%
          </span>
        </div>
      ))}
    </div>
  );
}

/** A plain column chart. Values are small integers here, so no axis is needed. */
export function Bars({
  data,
  color = "var(--accent)",
  suffix = "",
}: {
  data: Array<{ label: string; value: number; hint?: string }>;
  color?: string;
  suffix?: string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="bars">
      {data.map((d, i) => (
        <div className="bar-col" key={`${d.label}-${i}`} title={d.hint || d.label}>
          <span className="bar-cap tabular">{d.value || ""}</span>
          <span className="bar-track">
            <span
              className="bar-fill"
              style={{
                height: `${(d.value / max) * 100}%`,
                background: d.value ? color : "var(--stroke)",
              }}
            />
          </span>
          <span className="bar-x">
            {d.label}
            {suffix}
          </span>
        </div>
      ))}
    </div>
  );
}

