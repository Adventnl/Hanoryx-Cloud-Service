import { confirmAction, show } from "../../components/dialogs/dialogState";
import { Info } from "../../components/Panel";
import { roles } from "../../domain/constants";
import { app } from "../../domain/factories";
import type { App, Project } from "../../domain/types";
import { go } from "../../state/navigation";
import { audit, busy } from "../../state/operations";
import { db } from "../../state/workspace";

export const targets = ["systemd", "Docker", "Workers Static Assets"];

const portField = { label: "Port", type: "number", min: 1024, max: 65535 };

export function newApp(p: Project, next?: (a: App) => void) {
  show({
    title: "New application",
    fields: [
      {
        label: "Name",
        pattern: "[a-z][a-z0-9\\-]{0,39}",
        hint: "Lowercase letters, digits and hyphens",
      },
      { label: "Runtime", options: targets },
      {
        ...portField,
        value: String(
          3200 + db.projects.reduce((n, x) => n + x.apps.length, 0),
        ),
      },
    ],
    body: (v) => (
      <Info
        rows={{
          Project: p.name,
          Runtime:
            v.Runtime === targets[2] ? "Cloudflare edge" : "Ubuntu · Auckland",
          Access: "Private",
          Resources:
            v.Runtime === targets[2] ? "Static assets only" : "1 CPU · 512 MB",
        }}
      />
    ),
    submit: "Create application",
    run: (v) => {
      if (p.apps.some((a) => a.name === v.Name)) return "Name already in use.";
      if (db.projects.some((x) => x.apps.some((a) => a.port === +v.Port)))
        return "Port in use. Select another port.";
      const a = app(v.Name, v.Runtime, +v.Port);
      a.state = "Stopped";
      p.apps.unshift(a);
      audit(p, "Created " + a.name);
      if (next) next(a);
      else go("applications", p, a.id);
    },
  });
}

export function permissions(p: Project, a: App) {
  show({
    title: "Manage permissions",
    fields: roles.map((label) => ({
      label,
      options: ["Deny", "Allow"],
      value: a.rights.includes(label) ? "Allow" : "Deny",
    })),
    body: (
      <Info
        rows={{
          Service: a.name,
          Owner: "Host administrator",
          Dependencies: a.type,
          Change: "Grant selected controls only",
          Rollback: "Revoke permissions or unlink",
        }}
      />
    ),
    submit: "Apply permissions",
    run: (v) => {
      a.rights = roles.filter((x) => v[x] === "Allow");
      a.ownership = a.rights.length ? "Managed" : "Linked";
      audit(p, "Permissions updated for " + a.name);
    },
  });
}

export function service(p: Project, a: App, action: string) {
  confirmAction(
    action + " " + a.name + "?",
    p.name + " · " + a.type + " · :" + a.port,
    () => {
      if (busy(p)) return "Wait for the running operation.";
      a.state = action === "Stop" ? "Stopped" : "Running";
      audit(p, action + " · " + a.name);
    },
    action,
    action === "Stop",
  );
}
