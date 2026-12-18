import { memo, useId, useMemo, useState } from "react";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  ArrowLeftRight,
  CalendarDays,
  ChevronDown,
  Cpu,
  MemoryStick,
} from "lucide-react";
export const ranges = [
  "Last hour",
  "Last 24 hours",
  "Last 7 days",
  "Last 30 days",
];
export function Range({
  value,
  onChange,
}: {
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <label className="range btn">
      <CalendarDays size={16} />
      <span>{ranges[value]}</span>
      <b>{["1h", "24h", "7d", "30d"][value]}</b>
      <ChevronDown size={14} />
      <select
        value={value}
        aria-label="Time range"
        onChange={(e) => onChange(+e.target.value)}
      >
        {ranges.map((x, i) => (
          <option key={x} value={i}>
            {x}
          </option>
        ))}
      </select>
    </label>
  );
}
function data(seed: number, previous: boolean) {
  let state = seed + 231 + (previous ? 27493 : 0);
  const rand = () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
  const anchors = previous
    ? [
        22, 27, 23, 31, 30, 29, 22, 20, 24, 32, 30, 44, 39, 31, 34, 32, 33, 45,
        47, 45, 37, 38, 49, 46, 43,
      ]
    : [
        21, 26, 23, 33, 29, 19, 18, 27, 26, 36, 42, 60, 48, 53, 38, 34, 47, 45,
        56, 74, 61, 52, 57, 49, 62,
      ];
  let noise = 0;
  return Array.from({ length: 289 }, (_, i) => {
    const k = Math.floor(i / 12),
      r = (i % 12) / 12;
    noise = noise * 0.52 + (rand() - 0.5) * 12;
    const y =
      anchors[k] * (1 - r) +
      (anchors[k + 1] || 0) * r +
      noise +
      Math.sin(i * 0.59) * 2.8 +
      (rand() > 0.93 ? rand() * 15 : 0);
    return Math.min(98, Math.max(5, y));
  });
}
const metrics = [
  ["Requests", Activity],
  ["Bandwidth", ArrowLeftRight],
  ["CPU usage", Cpu],
  ["Memory usage", MemoryStick],
] as const;
export const Chart = memo(function Chart({
  range,
  scope = 1,
  empty = false,
}: {
  range: number;
  scope?: number;
  empty?: boolean;
}) {
  const [metric, pick] = useState(0),
    [cursor, track] = useState<number>();
  const uid = useId();
  const [points, prior] = useMemo(
    () =>
      [false, true].map((old) =>
        empty
          ? (Array(289).fill(0) as number[])
          : data(metric * 1024 + range * 100 + Math.round(scope * 20), old),
      ),
    [metric, range, scope, empty],
  );
  const path = (d: number[]) =>
    d
      .map(
        (y, i) =>
          (i ? "L" : "M") +
          ((i * 1000) / 288).toFixed(2) +
          "," +
          (200 - y * 2).toFixed(2),
      )
      .join("");
  const paths = useMemo(() => [path(points), path(prior)], [points, prior]);
  const max = [8000 * scope, 500 * scope, 100, 16][metric];
  const format = (n: number, axis = false) => {
    const v = (n * max) / 100;
    if (!v) return "0";
    if (metric === 0)
      return axis && v >= 1000
        ? +(v / 1000).toFixed(1) + "k"
        : Math.round(v).toLocaleString("en-US");
    return +v.toFixed(axis ? 1 : 2) + ["", " MB", "%", " GB"][metric];
  };
  const time = (i: number) => {
    const now = new Date();
    now.setSeconds(0, 0);
    if (range > 0) now.setMinutes(0);
    const date = new Date(
      now.getTime() - (1 - i / 288) * [1, 24, 168, 720][range] * 3600000,
    );
    if (range >= 2)
      return date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      });
    return date.toTimeString().slice(0, 5);
  };
  const vals = [
    [[52400, 1280000, 8540000, 38200000][range] * scope, ""],
    [[3.6, 84.6, 589, 2450][range] * scope, "GB"],
    [[21.8, 24.8, 28.5, 23.6][range] * scope, "%"],
    [[6.28, 6.42, 7.25, 6.92][range] * scope, "GB"],
  ] as const;
  const changes = [12.4, 8.2, -3.1, 2.6];
  const steps = range === 2 ? 7 : 6;
  return (
    <section className="panel analytics">
      <div className="metrics">
        {metrics.map(([name, Icon], i) => {
          const [value, unit] = vals[i],
            delta = changes[i] * (1 + (range - 1) * 0.14),
            Trend = delta < 0 ? ArrowDownRight : ArrowUpRight;
          return (
            <button
              key={name}
              aria-pressed={i === metric}
              onClick={() => {
                pick(i);
                track(undefined);
              }}
            >
              <span>
                <Icon size={16} />
                {name}
              </span>
              <div>
                <b>
                  {empty
                    ? "—"
                    : i === 0
                      ? new Intl.NumberFormat("en", {
                          notation: "compact",
                          maximumFractionDigits: 2,
                        }).format(value)
                      : +value.toFixed(2)}
                  {!empty && unit && <em>{unit}</em>}
                </b>
                {!empty && (
                  <small className={i === 3 ? "neutral" : ""}>
                    <Trend size={13} />
                    {Math.abs(delta).toFixed(1)}%
                  </small>
                )}
              </div>
            </button>
          );
        })}
      </div>
      {empty ? (
        <div className="empty">No samples in this period</div>
      ) : (
        <>
          <div className="plotWrap">
            <div className="yaxis">
              {[100, 75, 50, 25, 0].map((y) => (
                <span key={y}>{format(y, true)}</span>
              ))}
            </div>
            <div
              className="plot"
              role="slider"
              aria-label={metrics[metric][0] + " history"}
              aria-valuenow={cursor ?? 288}
              aria-valuemin={0}
              aria-valuemax={288}
              aria-valuetext={
                time(cursor ?? 288) + " " + format(points[cursor ?? 288])
              }
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                  e.preventDefault();
                  track(
                    Math.min(
                      288,
                      Math.max(
                        0,
                        (cursor ?? 288) + (e.key === "ArrowLeft" ? -1 : 1),
                      ),
                    ),
                  );
                }
              }}
              onBlur={() => track(undefined)}
              onPointerLeave={() => track(undefined)}
              onPointerMove={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                track(
                  Math.min(
                    288,
                    Math.max(
                      0,
                      Math.round(((e.clientX - r.left) / r.width) * 288),
                    ),
                  ),
                );
              }}
            >
              <svg viewBox="0 0 1000 200" preserveAspectRatio="none">
                <defs>
                  <linearGradient id={uid} x2="0" y2="1">
                    <stop stopColor="#26eaff" stopOpacity=".22" />
                    <stop offset="1" stopColor="#087dff" stopOpacity=".018" />
                  </linearGradient>
                </defs>
                {[0, 50, 100, 150, 200].map((y) => (
                  <path
                    key={y}
                    d={"M0," + y + "H1000"}
                    stroke="var(--line)"
                    strokeDasharray={y === 200 ? "" : "3 4"}
                  />
                ))}
                <g key={metric + "-" + range} className="trace">
                  <path
                    d={paths[0] + " L1000 200 H0Z"}
                    fill={"url(#" + uid + ")"}
                  />
                  <path
                    d={paths[1]}
                    fill="none"
                    stroke="#858e9e"
                    strokeWidth="1.45"
                    strokeDasharray="4 4"
                  />
                  <path
                    d={paths[0]}
                    fill="none"
                    stroke="var(--trace)"
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                  <path
                    className="chartPulse"
                    d={paths[0]}
                    fill="none"
                    pathLength="1000"
                    stroke="#edffff"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeDasharray="14 1000"
                  />
                </g>
              </svg>
              {cursor !== undefined && (
                <div className="cursor" style={{ left: cursor / 2.88 + "%" }}>
                  <i style={{ bottom: points[cursor] + "%" }} />
                  <div style={cursor > 144 ? { right: 12 } : { left: 12 }}>
                    <b>{time(cursor)}</b>
                    <span>
                      Current <b>{format(points[cursor])}</b>
                    </span>
                    <span>
                      Previous <b>{format(prior[cursor])}</b>
                    </span>
                  </div>
                </div>
              )}
            </div>
            <div className="xaxis">
              {Array.from({ length: steps + 1 }, (_, i) => (
                <span key={i}>{time((288 * i) / steps)}</span>
              ))}
            </div>
          </div>
          <div className="legend">
            <span />
            {metrics[metric][0]}
            <span />
            Previous period
          </div>
        </>
      )}
    </section>
  );
});
