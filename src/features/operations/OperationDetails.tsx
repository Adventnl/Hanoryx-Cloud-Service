import { Check, Clock3, RefreshCw, RotateCw } from "lucide-react";
import { Button } from "../../components/Button";
import { Clipboard } from "../../components/Clipboard";
import { Head } from "../../components/Head";
import { Info, Line, Panel } from "../../components/Panel";
import { Status } from "../../components/Status";
import type { Job, Project } from "../../domain/types";
import { go } from "../../state/navigation";
import { busy, retry } from "../../state/operations";
import { db, notify, save } from "../../state/workspace";

export function OperationDetails({ p, j }: { p?: Project; j: Job }) {
  const project = db.projects.find((x) => x.id === j.pid);
  const pending = ["Running", "Canceling"].includes(j.status);
  const failed = [
    "Failed",
    "Partially applied",
    "Canceled",
    "Unknown",
  ].includes(j.status);
  return (
    <>
      <Head title={j.action} back={() => go("operations", p)}>
        {pending && (
          <Button
            danger
            disabled={j.status === "Canceling"}
            onClick={() => {
              j.status = "Canceling";
              save("Cancellation requested");
            }}
          >
            Cancel
          </Button>
        )}
        {project && !project.archived && failed && !j.remove && (
          <Button
            icon={RotateCw}
            primary
            disabled={busy(project)}
            onClick={() => {
              const err = retry(j, project);
              if (err) notify(err);
            }}
          >
            Retry
          </Button>
        )}
      </Head>
      <div className="split">
        <div className="stack">
          <Panel title="Progress" action={<Status value={j.status} />}>
            {j.steps.map((s, i) => (
              <Line
                key={s}
                title={s}
                icon={
                  i < j.step ? (
                    <Check className="green" />
                  ) : i === j.step && pending ? (
                    <RefreshCw className="spin" />
                  ) : (
                    <Clock3 />
                  )
                }
                sub={i === j.step ? j.error : undefined}
              />
            ))}
          </Panel>
          {project && j.release && (
            <Panel>
              <Line
                title="View deployment"
                onClick={() => go("deployments", project, j.release)}
              />
            </Panel>
          )}
          {project && j.feature && (
            <Button onClick={() => go("overview", project)}>
              Project overview
            </Button>
          )}
        </div>
        <Panel title="Operation details">
          <Info
            rows={{
              ID: (
                <>
                  <code>op_{j.id}</code>
                  <Clipboard text={"op_" + j.id} />
                </>
              ),
              Project: j.project,
              Actor: db.email,
              Started: new Date(j.at).toLocaleString(),
              Attempt: j.attempt,
              Request: "req_" + j.id,
              Target: j.release ? "rev_" + j.release : j.feature || j.project,
              Expected: j.remove
                ? "Absent"
                : j.feature || j.release
                  ? "Ready"
                  : "Completed",
              Observed: j.status,
            }}
          />
        </Panel>
      </div>
    </>
  );
}
