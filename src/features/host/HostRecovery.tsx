import { Button } from "../../components/Button";
import { confirmAction } from "../../components/dialogs/dialogState";
import { Info, Line, Panel } from "../../components/Panel";
import { ago } from "../../domain/values";
import { audit } from "../../state/operations";
import { db } from "../../state/workspace";

export function HostRecovery() {
  return (
    <Panel title="PostgreSQL">
      <Info
        rows={{
          Cluster: "hc-main · 16",
          Snapshot: "Local · /data/recovery",
          Coverage: "Databases, roles, grants and Auth metadata",
          Separate: "Objects, configuration and keys",
          "Off-host copy": "Unavailable",
          "Restore check": db.jobs.find(
            (j) => j.action === "Disposable restore checked",
          )
            ? "Passed · " +
              ago(
                db.jobs.find((j) => j.action === "Disposable restore checked")!
                  .at,
              )
            : "Pending",
        }}
      />
      <Line
        title="Disposable restore"
        sub="Validate roles, queries and object references in a temporary cluster."
      >
        <Button
          onClick={() =>
            confirmAction(
              "Check recovery?",
              "Use a temporary copy of the local snapshot.",
              () => audit(undefined, "Disposable restore checked"),
              "Run check",
              false,
            )
          }
        >
          Run check
        </Button>
      </Line>
    </Panel>
  );
}
