import { Button } from "../../components/Button";
import { Clipboard } from "../../components/Clipboard";
import { confirmAction } from "../../components/dialogs/dialogState";
import { Head } from "../../components/Head";
import { Info, Panel } from "../../components/Panel";
import { Status } from "../../components/Status";
import type { Endpoint, Project } from "../../domain/types";
import { go } from "../../state/navigation";
import { audit } from "../../state/operations";

export function EndpointDetails({ p, r }: { p: Project; r: Endpoint }) {
  const a = p.apps.find((a) => a.id === r.app);
  return (
    <>
      <Head title={r.host} back={() => go("networking", p)}>
        <Button
          danger
          onClick={() =>
            confirmAction(
              "Remove route?",
              r.host,
              () => {
                p.routes = p.routes.filter((x) => x !== r);
                audit(p, "Route removed");
                go("networking", p);
              },
              "Remove",
            )
          }
        >
          Remove route
        </Button>
      </Head>
      <Panel
        title="HTTPS"
        action={
          <Status value={a?.state === "Running" ? "Online" : "Offline"} />
        }
      >
        <Info
          rows={{
            Address: (
              <span>
                https://{r.host} <Clipboard text={"https://" + r.host} />
              </span>
            ),
            Audience:
              r.access === "Tailscale Serve" ? "Private · tailnet" : "Public",
            Provider: r.access,
            Upstream: a?.name + " · :" + r.port,
            Policy:
              r.access === "Tailscale Serve"
                ? "Tailnet identity"
                : "Public HTTPS",
            TLS: "Managed",
            WebSockets: "Enabled",
          }}
        />
      </Panel>
    </>
  );
}
