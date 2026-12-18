import { Activity } from "lucide-react";
import { useState } from "react";
import { Head } from "../components/Head";
import { List } from "../components/List";
import { Line, Panel } from "../components/Panel";
import { Select } from "../components/Select";
import { Status } from "../components/Status";
import { ago } from "../domain/values";
import { OperationDetails } from "../features/operations/OperationDetails";
import { go, route } from "../state/navigation";
import { db } from "../state/workspace";

export function Operations() {
  const { p, detail } = route(),
    [filter, set] = useState("All states");
  const jobs = db.jobs.filter((j) => !p || j.pid === p.id);
  const j = jobs.find((j) => j.id === detail);
  if (j) return <OperationDetails p={p} j={j} />;
  return (
    <>
      <Head title="Operations" />
      <Panel>
        <List
          rows={jobs.filter(
            (j) => filter === "All states" || filter === j.status,
          )}
          placeholder="Search operations, requests or projects"
          filters={
            <Select
              value={filter}
              change={set}
              label="Operation state"
              items={[
                "All states",
                "Running",
                "Ready",
                "Failed",
                "Canceled",
                "Partially applied",
                "Unknown",
                "Completed",
              ]}
            />
          }
          search={(j) => j.project + j.action + "op_" + j.id + "req_" + j.id}
          empty="No operations"
        >
          {(j) => (
            <Line
              key={j.id}
              title={j.action}
              icon={<Activity />}
              sub={j.project + " · op_" + j.id}
              onClick={() => go("operations", p, j.id)}
            >
              <Status value={j.status} />
              <span className="dim optional">{ago(j.at)}</span>
            </Line>
          )}
        </List>
      </Panel>
    </>
  );
}
