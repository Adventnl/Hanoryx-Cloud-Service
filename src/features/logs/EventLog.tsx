import { useState } from "react";
import { Head } from "../../components/Head";
import { List } from "../../components/List";
import { Panel } from "../../components/Panel";
import { Select } from "../../components/Select";
import { go, route } from "../../state/navigation";
import { db } from "../../state/workspace";

export function EventLog({ source }: { source?: string }) {
  const { projects, p } = route(),
    [level, set] = useState("All levels");
  const lines = db.jobs
    .filter((j) => !p || p.id === j.pid)
    .flatMap((j) =>
      [...j.steps.slice(0, j.step), ...(j.error ? [j.error] : [])]
        .reverse()
        .map((text, i) => ({
          text,
          source: j.action,
          level: i === 0 && j.error ? "Error" : "Info",
          j,
        })),
    )
    .filter(
      (x) =>
        (!source || x.source.includes(source)) &&
        (level === "All levels" || level === x.level),
    )
    .slice(0, 500);
  return (
    <>
      {!source && <Head title="Logs" />}
      <Panel title={source || "Event stream"}>
        <List
          rows={lines}
          placeholder="Filter by message, operation or project"
          filters={
            <Select
              value={level}
              label="Log level"
              items={["All levels", "Info", "Error"]}
              change={set}
            />
          }
          search={(x) => x.text + x.j.id + x.j.project + x.source}
          limit={30}
          empty="No events"
        >
          {(x, i) => (
            <button
              key={i}
              className="log"
              onClick={() =>
                go(
                  "operations",
                  projects.find((p) => p.id === x.j.pid),
                  x.j.id,
                )
              }
            >
              <time>{new Date(x.j.at).toLocaleTimeString()}</time>
              <b className={x.level === "Error" ? "red" : ""}>{x.level}</b>
              <span>{x.source}</span>
              <span>{x.text}</span>
              <code>{x.j.id}</code>
            </button>
          )}
        </List>
      </Panel>
    </>
  );
}
