import { Play, Plus, RotateCw, Square } from "lucide-react";
import { Button } from "../../components/Button";
import { Info, Line, Panel } from "../../components/Panel";
import { Status } from "../../components/Status";
import type { App, Project } from "../../domain/types";
import { go } from "../../state/navigation";
import { busy } from "../../state/operations";
import { service, targets } from "./applicationActions";
import { endpoint } from "./endpointEditor";

export function ApplicationOverview({ p, a }: { p: Project; a: App }) {
  const edge = a.type === targets[2];
  const live = p.releases.find((r) => r.app === a.id && r.status === "Ready");
  return (
    <>
      <Panel
        title={<Status value={a.state} />}
        action={
          <div className="actions">
            {!edge &&
              ["Start", "Stop", "Restart"]
                .filter((op) => a.rights.includes(op))
                .map((op, i) => (
                  <Button
                    key={op}
                    icon={[Play, Square, RotateCw][i]}
                    disabled={
                      busy(p) || (op === "Start") === (a.state === "Running")
                    }
                    onClick={() => service(p, a, op)}
                  >
                    {op}
                  </Button>
                ))}
          </div>
        }
      >
        <Info
          rows={{
            Project: p.name,
            Ownership: a.ownership,
            Runtime:
              a.type + " · " + (edge ? "Cloudflare" : "Ubuntu · Auckland"),
            Source: a.image,
            Port: a.port,
            "Restart policy": edge ? "Provider managed" : a.policy,
            Health: a.state === "Running" ? "Passing" : "Unavailable",
            CPU: a.state === "Running" && !edge ? "2.4%" : "Unavailable",
            Memory:
              a.state === "Running" && !edge
                ? "128 MB / " + a.memory + " MB"
                : "Unavailable",
            Revision: live?.commit || "No release",
          }}
        />
      </Panel>
      <Panel
        title="Endpoints"
        action={
          <Button icon={Plus} onClick={() => endpoint(p, a)}>
            Add route
          </Button>
        }
      >
        {p.routes
          .filter((x) => x.app === a.id)
          .map((x) => (
            <Line
              key={x.host}
              title={x.host}
              sub={x.access}
              onClick={() => go("networking", p, x.host)}
            />
          ))}
      </Panel>
    </>
  );
}
