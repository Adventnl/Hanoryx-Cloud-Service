import { Button } from "../../components/Button";
import { confirmAction } from "../../components/dialogs/dialogState";
import { Line, Panel } from "../../components/Panel";
import { audit } from "../../state/operations";
import { db } from "../../state/workspace";
import { initialize } from "../settings/hostActions";

export function HostInstallation() {
  return (
    <Panel title="Control plane">
      <Line title="Initialize" sub="Review changes before installation.">
        <Button onClick={initialize}>Dry run</Button>
      </Line>
      <Line
        title="Restart management"
        sub="Keep applications running and reconcile jobs."
      >
        <Button
          onClick={() =>
            confirmAction(
              "Restart control plane?",
              "Workloads continue independently.",
              () => {
                audit(undefined, "Control plane restarted");
                location.reload();
              },
              "Restart",
            )
          }
        >
          Restart
        </Button>
      </Line>
      <Line title="Host reboot" sub="Interrupt active coding processes.">
        <Button
          onClick={() =>
            confirmAction(
              "Simulate host reboot?",
              "Active sessions will need to resume from history.",
              () => {
                for (const p of db.projects)
                  for (const s of p.sessions)
                    if (
                      ["Running", "Applying", "Awaiting approval"].includes(
                        s.state,
                      )
                    ) {
                      s.state = "Interrupted";
                      s.events.push("Host restarted. Process interrupted.");
                    }
                audit(undefined, "Host rebooted");
              },
              "Reboot",
            )
          }
        >
          Reboot
        </Button>
      </Line>
    </Panel>
  );
}
