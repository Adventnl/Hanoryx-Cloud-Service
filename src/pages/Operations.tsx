import { ProjectBackend } from "../live/ProjectBackend";
import { Activity } from "lucide-react";
import { useEffect, useState } from "react";
import { request, type Operation } from "../api/client";
import { Head } from "../components/Head";
import { List } from "../components/List";
import { Info, Line, Panel } from "../components/Panel";
import { Select } from "../components/Select";
import { Status } from "../components/Status";
import { ago } from "../domain/values";
import { OperationDetails } from "../features/operations/OperationDetails";
import { go, route } from "../state/navigation";
import { expireSession } from "../state/ownerSession";
import { db, demoMode } from "../state/workspace";

export function Operations() {
  const { detail, p } = route();
  if (demoMode) return <DemoOperations />;
  return (
    <>
      <Head
        title={detail ? "Operation details" : "Operations"}
        back={detail ? () => go("operations", p) : undefined}
      />
      {detail ? (
        <LiveOperation key={detail} id={detail} />
      ) : (
        <ProjectBackend view="Activity" />
      )}
    </>
  );
}

function LiveOperation({ id }: { id: string }) {
  const [operation, setOperation] = useState<Operation>();
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    request<Operation>("/operations/" + encodeURIComponent(id))
      .then((data) => {
        if (current) setOperation(data);
      })
      .catch((error: unknown) => {
        if (current && !expireSession(error))
          setError(
            error instanceof Error
              ? error.message
              : "Could not load operation.",
          );
      });
    return () => {
      current = false;
    };
  }, [id]);
  return (
    <Panel title={operation?.kind ?? "Operation"}>
      {error ? (
        <p role="alert">{error}</p>
      ) : operation ? (
        <Info
          rows={{
            Operation: <code>{operation.id}</code>,
            Status: (
              <Status
                value={operation.status.replace(/^./, (letter) =>
                  letter.toUpperCase(),
                )}
              />
            ),
            Created: new Date(operation.created_at * 1000).toLocaleString(),
            Request: <code>{operation.request_id}</code>,
          }}
        />
      ) : (
        <p role="status">Loading operation…</p>
      )}
    </Panel>
  );
}

function DemoOperations() {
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
