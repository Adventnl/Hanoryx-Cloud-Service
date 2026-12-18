import { confirmAction, show } from "../../components/dialogs/dialogState";
import { Info } from "../../components/Panel";
import type { App, Project } from "../../domain/types";
import { id } from "../../domain/values";
import { busy, deploy } from "../../state/operations";
import { notify } from "../../state/workspace";
import { enable } from "../projects/capabilityActions";
import { newApp, targets } from "./applicationActions";

export function newDeployment(p: Project, target?: App, git = false) {
  if (busy(p)) return notify("Wait for the current operation to finish.");
  if (!p.repo || p.caps.Repository !== "Ready")
    return confirmAction(
      "Connect a repository",
      <p>Choose a GitHub repository for {p.name} first.</p>,
      () => enable(p, "Repository"),
      "Connect repository",
      false,
    );
  const apps = target
    ? [target]
    : p.apps.filter((a) => a.rights.includes("Deploy"));
  if (!apps.length) return newApp(p, (a) => newDeployment(p, a, git));
  const commits = [id(), id(), id()];
  show({
    title: git ? "GitHub push" : "New deployment",
    fields: [
      { label: "Application", options: apps.map((x) => x.name) },
      { label: "Commit", options: commits },
      { label: "Message", value: "Update " + p.name },
      {
        label: "Build executor",
        options:
          apps[0].type === targets[2]
            ? ["Cloudflare", "GitHub Actions", "Ubuntu"]
            : ["Ubuntu", "GitHub Actions", "Cloudflare"],
      },
      { label: "Build command", value: "npm run build" },
      { label: "Output directory", value: "dist" },
    ],
    body: (v) => (
      <Info
        rows={{
          Repository: p.repo + " · " + p.branch,
          Runtime: apps.find((a) => a.name === v.Application)?.type,
          Delivery:
            v["Build executor"] === "Cloudflare"
              ? "Provider build · Static assets"
              : "Hanoryx artifact",
          Access: "Keep existing routes · Private by default",
          Budget: "2 CPU · 2 GB · 10 min",
          Secrets: "No build secrets",
        }}
      />
    ),
    submit: git ? "Push commit" : "Deploy",
    run: (v) => {
      const a = apps.find((a) => a.name === v.Application)!;
      if (!v["Build command"].trim()) return "Enter a build command.";
      if (v["Build executor"] === "Cloudflare" && a.type !== targets[2])
        return "Cloudflare builds require a static site.";
      if (
        !/^[\w/-]+$/.test(v["Output directory"]) ||
        v["Output directory"].startsWith("/")
      )
        return "Use a relative output directory.";
      return deploy(p, {
        id: id(),
        at: Date.now(),
        title: v.Message,
        app: a.id,
        repo: p.repo,
        commit: v.Commit,
        branch: p.branch,
        target: a.type,
        build: v["Build executor"],
        trigger: git ? "GitHub" : "Manual",
        delivery: git ? id() : undefined,
        recipe: v["Build command"],
        path: v["Output directory"],
        status: "Building",
      });
    },
  });
}
