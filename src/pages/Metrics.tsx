import { ProjectBackend } from "../live/ProjectBackend";
import { demoMode } from "../state/workspace";
import { useState } from "react";
import { Head } from "../components/Head";
import { Line, Panel } from "../components/Panel";
import { Chart } from "../features/metrics/Chart";
import { Range } from "../features/metrics/Range";
import { go, route } from "../state/navigation";

export function Metrics() {
  return demoMode ? (
    <DemoMetrics />
  ) : (
    <>
      <Head title="Metrics" />
      <ProjectBackend view="Usage" />
    </>
  );
}

function DemoMetrics() {
  const { p, projects } = route(),
    [range, set] = useState(1);
  return (
    <>
      <Head title="Metrics">
        <Range value={range} onChange={set} />
      </Head>
      <Chart
        range={range}
        scope={p ? (p.logo + 2) * 0.05 : 1}
        empty={!projects.some((p) => p.apps.length)}
      />
      <Panel title="Processes">
        {projects.flatMap((p) =>
          p.apps.map((a) => (
            <Line
              key={a.id}
              title={a.name}
              sub={p.name + " · " + a.type}
              onClick={() => go("applications", p, a.id)}
            >
              {a.state === "Running" && !a.type.startsWith("Workers")
                ? "2.4% CPU · 128 MB"
                : "Unavailable"}
            </Line>
          )),
        )}
      </Panel>
    </>
  );
}
