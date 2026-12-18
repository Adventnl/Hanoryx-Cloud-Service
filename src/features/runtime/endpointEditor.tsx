import { confirmAction, show } from "../../components/dialogs/dialogState";
import type { App, Project } from "../../domain/types";
import { go } from "../../state/navigation";
import { audit } from "../../state/operations";
import { db } from "../../state/workspace";

export function endpoint(p: Project, a?: App) {
  const apps = a ? [a] : p.apps.filter((x) => x.rights.includes("Deploy"));
  if (!apps.length)
    return show({
      title: "Application required",
      body: "Add an application or grant deploy rights first.",
    });
  show({
    title: "Add route",
    fields: [
      { label: "Application", options: apps.map((a) => a.name) },
      {
        label: "Hostname",
        placeholder: "app.example.com",
        pattern: "[a-z0-9][a-z0-9.\\-]+[.][a-z]{2,}",
      },
      {
        label: "Access",
        options: ["Tailscale Serve", "Tailscale Funnel", "Cloudflare public"],
      },
    ],
    body: (v) => (
      <p>
        {v.Access === "Tailscale Serve"
          ? "Only tailnet members can connect."
          : "Anyone on the internet can reach this address."}
      </p>
    ),
    submit: "Add route",
    run: (v) => {
      if (db.projects.some((x) => x.routes.some((r) => r.host === v.Hostname)))
        return "Hostname already in use.";
      const a = apps.find((a) => a.name === v.Application)!;
      function add() {
        p.routes.push({
          app: a.id,
          port: a.port,
          host: v.Hostname,
          access: v.Access,
        });
        audit(p, "Route added · " + v.Hostname);
        go("networking", p, v.Hostname);
      }
      if (v.Access === "Tailscale Serve") add();
      else
        confirmAction(
          "Publish to the internet?",
          v.Hostname + " → " + a.name + " via " + v.Access,
          add,
          "Publish",
        );
    },
  });
}
