import { HardDrive, RefreshCw } from "lucide-react";
import { Button } from "../../components/Button";
import { inspect } from "../../components/dialogs/Dialog";
import { Info, Line, Panel } from "../../components/Panel";
import { Status } from "../../components/Status";
import { filesystems } from "../../domain/constants";
import { audit } from "../../state/operations";
import { db } from "../../state/workspace";
import { limits } from "../settings/hostActions";

export function HostResources() {
  const stale = db.staleSince > 0;
  return (
    <>
      <div className="split">
        <Panel title="Host">
          <Info
            rows={{
              System: "Ubuntu 24.04 LTS",
              Location: "Auckland, NZ",
              Processor: "Intel Core i7-8086K",
              CPU: "24.8% · 6 cores",
              Memory: "6.42 GB / 16 GB",
              Uptime: "32 days, 4 hours",
            }}
          />
        </Panel>
        <Panel
          title="Capacity"
          action={<Button onClick={limits}>Edit limits</Button>}
        >
          <Info
            rows={{
              "Parallel builds": db.limits.builds,
              "Codex sessions": db.limits.sessions,
              "Disk threshold": db.limits.disk + "%",
              Connections: "24 / 100",
              "Peak build memory": "1.8 GB",
              "Disk I/O": "14.2 MB/s",
            }}
          />
        </Panel>
      </div>
      <Panel title="Filesystems">
        {filesystems.map(([mount, total, free, percent, type]) => (
          <div className="disk" key={mount}>
            <Line
              title={mount + " · " + type}
              icon={<HardDrive />}
              sub={
                "ext4 · " + free + " free of " + total + " · Health unavailable"
              }
            >
              {Number(percent) >= db.limits.disk ? (
                <Status value="Needs attention" />
              ) : (
                percent + "%"
              )}
            </Line>
            <progress max={100} value={percent} />
          </div>
        ))}
      </Panel>
      <Panel
        title="Providers"
        action={
          <Button
            icon={RefreshCw}
            onClick={() => {
              db.staleSince = 0;
              audit(undefined, "Provider status refreshed");
            }}
          >
            Refresh
          </Button>
        }
      >
        {["Ubuntu", "GitHub", "Cloudflare", "Tailscale"].map((name) => (
          <Line
            title={name}
            key={name}
            onClick={() =>
              inspect(name, {
                Status: stale ? "Stale" : "Connected",
                Observed: new Date(
                  db.staleSince || Date.now(),
                ).toLocaleString(),
                Access: name === "GitHub" ? "Selected repositories" : "Owner",
              })
            }
          >
            <Status value={stale ? "Unknown" : "Connected"} />
          </Line>
        ))}
      </Panel>
    </>
  );
}
