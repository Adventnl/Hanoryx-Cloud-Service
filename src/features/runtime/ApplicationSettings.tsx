import { Button } from "../../components/Button";
import { confirmAction, show } from "../../components/dialogs/dialogState";
import { Line, Panel } from "../../components/Panel";
import type { App, Project } from "../../domain/types";
import { go } from "../../state/navigation";
import { audit, busy } from "../../state/operations";
import { db } from "../../state/workspace";
import { permissions, targets } from "./applicationActions";

export function ApplicationSettings({ p, a }: { p: Project; a: App }) {
  const owned = a.ownership === "Owned";
  const edge = a.type === targets[2];
  const remove = owned ? "Delete" : "Unlink";
  return (
    <Panel title="Configuration">
      {owned ? (
        !edge && (
          <Line
            title="Runtime limits"
            sub={a.cpu + " CPU · " + a.memory + " MB"}
          >
            <Button
              onClick={() =>
                show({
                  title: "Runtime configuration",
                  fields: [
                    {
                      label: a.type === "Docker" ? "Image" : "Start command",
                      value: a.image,
                    },
                    {
                      label: "Restart policy",
                      options: ["On failure", "Always", "Never"],
                      value: a.policy,
                    },
                    {
                      label: "CPU",
                      type: "number",
                      min: 1,
                      max: 6,
                      value: String(a.cpu),
                    },
                    {
                      label: "Memory (MB)",
                      type: "number",
                      min: 128,
                      max: 8192,
                      value: String(a.memory),
                    },
                  ],
                  run: (v) => {
                    a.image = v.Image || v["Start command"];
                    a.policy = v["Restart policy"];
                    a.cpu = +v.CPU;
                    a.memory = +v["Memory (MB)"];
                    audit(p, "Runtime updated");
                  },
                })
              }
            >
              Edit
            </Button>
          </Line>
        )
      ) : (
        <Line
          title="Management rights"
          sub={a.rights.join(", ") || "Read only"}
        >
          <Button onClick={() => permissions(p, a)}>Manage</Button>
        </Line>
      )}
      <Line title={remove + " application"}>
        <Button
          danger
          disabled={busy(p)}
          onClick={() =>
            confirmAction(
              remove + " " + a.name + "?",
              owned
                ? "Removes the runtime and its routes."
                : "The host service will be preserved.",
              () => {
                p.apps = p.apps.filter((x) => x !== a);
                p.routes = p.routes.filter((x) => x.app !== a.id);
                p.secrets.forEach(
                  (s) => (s.targets = s.targets.filter((t) => t !== a.id)),
                );
                if (!owned)
                  db.inventory.push({
                    ...a,
                    ownership: "Discovered",
                    rights: [],
                  });
                audit(p, remove + " " + a.name);
                go("applications", p);
              },
              remove,
            )
          }
        >
          {remove}
        </Button>
      </Line>
    </Panel>
  );
}
