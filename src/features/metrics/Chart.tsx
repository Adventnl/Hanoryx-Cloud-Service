import {
  Activity,
  ArrowDownRight,
  ArrowLeftRight,
  ArrowUpRight,
  Cpu,
  MemoryStick,
} from "lucide-react";
import { memo, useState } from "react";
import { MetricPlot } from "./MetricPlot";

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
  const vals = [
    [[52400, 1280000, 8540000, 38200000][range] * scope, ""],
    [[3.6, 84.6, 589, 2450][range] * scope, "GB"],
    [[21.8, 24.8, 28.5, 23.6][range] * scope, "%"],
    [[6.28, 6.42, 7.25, 6.92][range] * scope, "GB"],
  ] as const;
  const changes = [12.4, 8.2, -3.1, 2.6];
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
        <MetricPlot
          metric={metric}
          name={metrics[metric][0]}
          range={range}
          scope={scope}
          cursor={cursor}
          track={track}
        />
      )}
    </section>
  );
});
