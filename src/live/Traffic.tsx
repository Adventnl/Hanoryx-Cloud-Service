import { useState } from "react";
import { List } from "../components/List";
import { Panel } from "../components/Panel";
import type { Traffic } from "./workload";

const clock = (t: number) =>
  new Date(t * 60000).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
type Minute = Traffic["minutes"][number];
export function Charts({
  data,
  compact = false,
}: {
  data: Traffic;
  compact?: boolean;
}) {
  const [range, setRange] = useState(60);
  const end = data.minutes.at(-1);
  if (!end) return null;
  const samples = data.minutes.filter((m) => m.t > end.t - range);
  const sum = (key: "total" | "failed" | "denied" | "ms") =>
    samples.reduce((a, m) => a + m[key], 0);
  const total = sum("total");
  const metrics: [string, string, (m: Minute) => number | undefined][] = [
    ["Requests", total.toLocaleString(), (m) => m.total],
    ["Server errors", String(sum("failed")), (m) => m.failed],
    [
      "Mean duration",
      total ? (sum("ms") / total).toFixed(1) + " ms" : "—",
      (m) => (m.total ? m.ms / m.total : undefined),
    ],
    ["401 / 403", String(sum("denied")), (m) => m.denied],
    ["CPU", end.cpu == null ? "—" : end.cpu + "%", (m) => m.cpu],
    [
      "Memory",
      end.memory == null ? "—" : (end.memory / 1048576).toFixed(1) + " MiB",
      (m) => (m.memory == null ? undefined : m.memory / 1048576),
    ],
  ];
  return (
    <Panel
      title="Origin metrics"
      action={
        compact ? (
          <small>Last hour</small>
        ) : (
          <select
            aria-label="Metrics interval"
            value={range}
            onChange={(e) => setRange(+e.target.value)}
          >
            <option value="15">Last 15 minutes</option>
            <option value="60">Last hour</option>
          </select>
        )
      }
    >
      <div className="trafficGrid">
        {metrics.slice(0, compact ? 3 : 6).map(([name, value, read]) => {
          const peak = Math.max(0, ...samples.map((m) => read(m) ?? 0));
          const max = peak || 1;
          return (
            <div key={name} className="trafficCard">
              <small>{name}</small>
              <strong>{value}</strong>
              <svg
                role="img"
                aria-label={
                  name + " per minute, peak " + Number(peak.toFixed(2))
                }
                viewBox="0 0 240 60"
                preserveAspectRatio="none"
              >
                {[12, 32, 52].map((y) => (
                  <path
                    key={y}
                    d={"M0 " + y + "h240"}
                    stroke="var(--line)"
                    strokeDasharray="3 3"
                  />
                ))}
                {samples.map((m, i) => {
                  const v = read(m);
                  if (v == null) return null;
                  const x =
                      (240 * (m.t - samples[0].t + 0.5)) /
                      (end.t - samples[0].t + 1),
                    y = 55 - (v / max) * 49;
                  const prev = samples[i - 1];
                  const before = prev && read(prev);
                  const width = 240 / (end.t - samples[0].t + 1);
                  return (
                    <g key={m.t}>
                      <title>
                        {clock(m.t) + " · " + name + " " + Number(v.toFixed(2))}
                      </title>
                      {before != null && prev.t === m.t - 1 && (
                        <>
                          <path
                            d={`M${x - width} 57V${55 - (before / max) * 49}L${x} ${y}V57Z`}
                            fill="currentColor"
                            opacity=".1"
                          />
                          <path
                            d={`M${x - width} ${55 - (before / max) * 49}L${x} ${y}`}
                            stroke="currentColor"
                            strokeWidth="1.6"
                          />
                        </>
                      )}
                      <circle
                        cx={x}
                        cy={y}
                        r={samples.length < 12 ? 2 : 1}
                        fill="currentColor"
                      />
                      <rect
                        x={x - width / 2}
                        width={width}
                        height="60"
                        fill="transparent"
                      />
                    </g>
                  );
                })}
              </svg>
            </div>
          );
        })}
      </div>
      <small className="trafficCaption">
        {clock(samples[0].t)} – {clock(end.t)} · {samples.length} minutes of
        data · Includes health checks. History resets on restart.
      </small>
    </Panel>
  );
}

export function Events({ data }: { data: Traffic }) {
  return (
    <Panel
      title="Origin requests"
      action={<small>Latest 40 API calls and errors</small>}
    >
      <div className="pad stack">
        <p>
          Requests that stop at Cloudflare or lose connection before reaching
          the app won’t appear here.
        </p>
        <List
          rows={data.events}
          search={(e) => [e.route, e.method, e.code].join(" ")}
          placeholder="Filter by route, method or status"
          empty="No matching requests"
        >
          {(e, i) => (
            <div className="trafficEvent" key={e.at + "-" + i}>
              <time>{new Date(e.at).toLocaleTimeString()}</time>
              <span>
                {e.method} · {e.route}
              </span>
              <strong data-failed={e.code >= 400}>{e.code}</strong>
              <span>{e.ms} ms</span>
            </div>
          )}
        </List>
      </div>
    </Panel>
  );
}
