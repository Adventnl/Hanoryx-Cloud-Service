import { show } from "../../components/dialogs/dialogState";
import { Info } from "../../components/Panel";
import { audit } from "../../state/operations";
import { db } from "../../state/workspace";

export function limits() {
  show({
    title: "Resource limits",
    fields: [
      {
        label: "Parallel builds",
        type: "number",
        min: 1,
        max: 6,
        value: String(db.limits.builds),
      },
      {
        label: "Sessions",
        type: "number",
        min: 1,
        max: 8,
        value: String(db.limits.sessions),
      },
      {
        label: "Disk warning (%)",
        type: "number",
        min: 10,
        max: 99,
        value: String(db.limits.disk),
      },
    ],
    run: (v) => {
      db.limits = {
        disk: +v["Disk warning (%)"],
        sessions: +v.Sessions,
        builds: +v["Parallel builds"],
      };
      audit(undefined, "Limits updated");
    },
  });
}

export function initialize() {
  show({
    title: "Installation plan",
    body: (
      <Info
        rows={{
          Host: "hanoryx-server",
          Architecture: "amd64",
          Ports: "Available",
          Packages: "Control plane · Static dashboard",
          Preserve: "Owner, existing services, proxy, disks and project data",
          Access: "Private · Tailscale",
        }}
      />
    ),
    submit: "Apply plan",
    run: () => audit(undefined, "Installation verified"),
  });
}
