import { GitBranch } from "lucide-react";
import { Button } from "../components/Button";
import { show } from "../components/dialogs/dialogState";
import { Line, Panel } from "../components/Panel";
import type { Project } from "../domain/types";
import { newDeployment } from "../features/runtime/deploymentEditor";
import { go } from "../state/navigation";
import { audit } from "../state/operations";

export function Repository({ p }: { p: Project }) {
  return (
    <Panel title={p.repo}>
      <Line
        icon={<GitBranch />}
        title={p.branch}
        sub="Authorized GitHub branch"
      >
        <Button
          onClick={() =>
            show({
              title: "Change branch",
              fields: [
                {
                  label: "Branch",
                  value: p.branch,
                  pattern: "[a-zA-Z0-9_./\\-]+",
                },
              ],
              run: (v) => {
                p.branch = v.Branch;
                audit(p, "Branch updated");
              },
            })
          }
        >
          Change
        </Button>
      </Line>
      <Line
        title="Deploy on push"
        sub={p.auto ? "Only pushes to " + p.branch : "Manual deployment"}
      >
        <Button
          onClick={() => {
            p.auto = !p.auto;
            audit(p, "GitHub trigger " + (p.auto ? "enabled" : "disabled"));
          }}
        >
          {p.auto ? "Disable" : "Enable"}
        </Button>
      </Line>
      {p.auto && (
        <Line title="Push event">
          <Button onClick={() => newDeployment(p, undefined, true)}>
            Simulate push
          </Button>
        </Line>
      )}
      <Line title="Release history" onClick={() => go("deployments", p)} />
    </Panel>
  );
}
