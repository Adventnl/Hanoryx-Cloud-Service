import { useId, useMemo } from "react";
import { data } from "./series";

export function MetricPlot({
  metric,
  name,
  range,
  scope,
  cursor,
  track,
}: {
  metric: number;
  name: string;
  range: number;
  scope: number;
  cursor?: number;
  track: (cursor?: number) => void;
}) {
  const uid = useId();
  const [points, prior] = useMemo(
    () =>
      [false, true].map((old) =>
        data(metric * 1024 + range * 100 + Math.round(scope * 20), old),
      ),
    [metric, range, scope],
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
  const steps = range === 2 ? 7 : 6;
  return (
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
          aria-label={name + " history"}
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
                Math.max(0, Math.round(((e.clientX - r.left) / r.width) * 288)),
              ),
            );
          }}
        >
          <svg viewBox="0 0 1000 200" preserveAspectRatio="none">
            <defs>
              <linearGradient id={uid} x2="0" y2="1">
                <stop stopColor="var(--accent)" stopOpacity=".22" />
                <stop offset="1" stopColor="var(--accent-highlight)" stopOpacity=".018" />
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
                stroke="var(--muted)"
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
                stroke="var(--cream)"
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
        {name}
        <span />
        Previous period
      </div>
    </>
  );
}
