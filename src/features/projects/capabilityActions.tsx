import {
  Braces,
  Database,
  GitBranch,
  HardDrive,
  Terminal,
  Users,
} from "lucide-react";
import { confirmAction, show } from "../../components/dialogs/dialogState";
import { Info } from "../../components/Panel";
import { type Feature, type Project } from "../../domain/types";
import { busy, start } from "../../state/operations";

export const destinations: Record<Feature, string> = {
  Database: "database",
  Authentication: "auth",
  "REST API": "rest",
  Storage: "storage",
  Repository: "repository",
  Development: "development",
};
export const specs = {
  Database: [
    "PostgreSQL 16 · Dedicated database, admin and runtime roles",
    "32 MB RAM · 20 connections · SSD",
    Database,
  ],
  Authentication: [
    "Private email registration · Separate signing key",
    "48 MB RAM · 5 connections",
    Users,
  ],
  "REST API": [
    "PostgREST · Public schema with role checks",
    "25 MB RAM · 5 connections",
    Braces,
  ],
  Storage: [
    "Dedicated bucket namespace and metadata",
    "84 MB RAM · HDD",
    HardDrive,
  ],
  Repository: [
    "Authorized GitHub repository",
    "Read access · No builds",
    GitBranch,
  ],
  Development: [
    "Restricted Ubuntu workspace",
    "1 GB RAM during sessions",
    Terminal,
  ],
} as const;
export function enable(p: Project, f: Feature): void {
  const prereq = ["Authentication", "REST API", "Storage"].includes(f)
    ? "Database"
    : undefined;
  if (prereq && p.caps[prereq] !== "Ready")
    return confirmAction(
      "Database required",
      <p>
        Enable a database for {p.name} before adding {f}.
      </p>,
      () => enable(p, prereq),
      "Review database",
      false,
    );
  const [desc, cost] = specs[f];
  show({
    title: "Enable " + f,
    fields:
      f === "Repository"
        ? [
            {
              label: "GitHub repository",
              placeholder: "owner/repository",
              pattern: "[A-Za-z0-9_.\\-]+/[A-Za-z0-9_.\\-]+",
            },
            { label: "Branch", value: "main" },
          ]
        : [],
    body: (
      <Info
        rows={{
          Project: p.name,
          Location:
            f === "Repository" ? "GitHub" : "hanoryx-server · Auckland, NZ",
          Resources: desc,
          "Estimated use": cost,
          ...(f === "Database"
            ? {
                Cluster: "hc-main · shared · 58 GB free",
                Preflight: "Extensions and roles compatible",
              }
            : {}),
        }}
      />
    ),
    submit: "Enable " + f,
    run: (v) => {
      if (busy(p)) return "Wait for the current operation to finish.";
      if (f === "Repository") {
        p.repo = v["GitHub repository"];
        p.branch = v.Branch;
      }
      return start(p, "Enable " + f, { feature: f });
    },
  });
}
export function disable(p: Project, f: Feature) {
  if (
    f === "Database" &&
    ["Authentication", "Storage", "REST API"].some((k) => p.caps[k as Feature])
  )
    return show({
      title: "Database in use",
      body: "Remove dependent Auth, REST and Storage capabilities first.",
    });
  if (
    f === "Development" &&
    p.sessions.some((s) =>
      ["Running", "Applying", "Awaiting approval"].includes(s.state),
    )
  )
    return show({
      title: "Active session",
      body: "Cancel active sessions before removing the workspace.",
    });
  confirmAction(
    "Remove " + f + "?",
    <p>
      {p.name} will lose its {f} configuration and related data. This cannot be
      undone.
    </p>,
    () => start(p, "Remove " + f, { feature: f, remove: true }),
    "Remove",
  );
}
