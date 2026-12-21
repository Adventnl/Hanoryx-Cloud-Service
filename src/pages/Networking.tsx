import { ProjectBackend } from "../live/ProjectBackend";
import { demoMode } from "../state/workspace";
import { Globe, Plus } from "lucide-react";
import { Button } from "../components/Button";
import { inspect } from "../components/dialogs/Dialog";
import { Head } from "../components/Head";
import { List } from "../components/List";
import { Line, Panel } from "../components/Panel";
import { Status } from "../components/Status";
import { chooseProject } from "../features/projects/chooseProject";
import { EndpointDetails } from "../features/runtime/EndpointDetails";
import { endpoint } from "../features/runtime/endpointEditor";
import { go, route } from "../state/navigation";

export function Networking() {
  return demoMode ? (
    <DemoNetworking />
  ) : (
    <>
      <Head title="Networking" />
      <ProjectBackend view="Site" />
    </>
  );
}

function DemoNetworking() {
  const { p, detail, projects } = route(),
    r = p?.routes.find((r) => r.host === detail);
  if (p && r) return <EndpointDetails p={p} r={r} />;
  return (
    <>
      <Head title="Networking">
        <Button
          primary
          icon={Plus}
          onClick={() => chooseProject((p) => endpoint(p))}
        >
          Add route
        </Button>
      </Head>
      <Panel title="Endpoints">
        <List
          rows={projects.flatMap((p) => p.routes.map((r) => ({ p, r })))}
          search={({ p, r }) => p.name + r.host}
          placeholder="Search endpoints"
          empty="No routes"
        >
          {({ p, r }) => (
            <Line
              key={r.host}
              title={r.host}
              icon={<Globe />}
              sub={p.name + " · " + r.access}
              onClick={() => go("networking", p, r.host)}
            >
              <Status
                value={r.access === "Tailscale Serve" ? "Private" : "Public"}
              />
            </Line>
          )}
        </List>
      </Panel>
      <Panel title="Private access">
        {["Tailscale", "Cloudflare Tunnel", "OpenSSH", "SFTP"].map(
          (name, i) => (
            <Line
              key={name}
              title={name}
              sub={
                [
                  "hanoryx-server · Serve",
                  "hc-ingress · HTTPS",
                  "Restricted workspace · Port 22",
                  "Project files · Port 22",
                ][i]
              }
              onClick={() =>
                inspect(name, {
                  Host: "hanoryx-server",
                  Scope: p?.name || "Owner",
                  Access:
                    i > 1
                      ? "SSH key · workspace account"
                      : i
                        ? "Explicit routes only"
                        : "Tailnet",
                  ...(i > 1
                    ? {
                        Command:
                          (i === 2 ? "ssh " : "sftp ") +
                          "workspace@hanoryx-server",
                      }
                    : {}),
                })
              }
            >
              <Status value="Connected" />
            </Line>
          ),
        )}
      </Panel>
    </>
  );
}
