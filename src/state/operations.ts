import { deploySteps } from "../domain/constants";
import type { Feature, Job, Project, Release } from "../domain/types";
import { id } from "../domain/values";
import { go } from "./navigation";
import { db, save } from "./workspace";

export function audit(
  p: Project | undefined,
  action: string,
  message = action,
) {
  db.jobs.unshift({
    id: id(),
    pid: p?.id || "all",
    project: p?.name || "Hanoryx Cloud",
    action,
    at: Date.now(),
    steps: [action],
    step: 1,
    status: "Completed",
    attempt: 1,
  });
  if (p) p.updated = Date.now();
  save(message);
}

export function busy(p: Project) {
  return db.jobs.some(
    (j) => j.pid === p.id && ["Running", "Canceling"].includes(j.status),
  );
}

export function start(
  p: Project,
  action: string,
  options: {
    feature?: Feature;
    release?: string;
    remove?: boolean;
    attempt?: number;
  },
) {
  if (!db.projects.includes(p)) return "Project changed. Reopen this action.";
  if (
    options.feature &&
    ["Authentication", "Storage", "REST API"].includes(options.feature) &&
    !options.remove &&
    p.caps.Database !== "Ready"
  )
    return "A ready database is required.";
  if (
    options.feature === "Database" &&
    options.remove &&
    (p.caps.Authentication || p.caps.Storage || p.caps["REST API"])
  )
    return "Remove database dependencies first.";
  if (busy(p))
    return "Another operation is running. Check Operations and retry.";
  if (p.archived) return "Restore this project first.";
  if (db.staleSince)
    return "Provider status is stale. Reconnect before starting an operation.";
  if (
    options.release &&
    db.jobs.filter((j) => j.release && j.status === "Running").length >=
      db.limits.builds
  )
    return "Build limit reached. Wait for another build to finish.";
  const steps = options.release
    ? deploySteps
    : options.remove
      ? ["Check dependencies", "Remove resources", "Verify removal"]
      : options.feature === "Database"
        ? [
            "Check cluster capacity",
            "Allocate roles",
            "Create database",
            "Verify grants",
            "Run scoped query",
          ]
        : [
            "Review prerequisites",
            "Allocate resources",
            "Configure access",
            "Verify health",
          ];
  const j: Job = {
    id: id(),
    pid: p.id,
    project: p.name,
    action,
    at: Date.now(),
    steps,
    step: 0,
    status: "Running",
    attempt: 1,
    ...options,
    fail: db.failure,
  };
  db.failure = "None";
  if (j.feature) p.caps[j.feature] = j.remove ? "Deleting" : "Provisioning";
  db.jobs.unshift(j);
  save();
  go("operations", p, j.id);
}

export function retry(j: Job, p: Project) {
  if (
    j.feature &&
    db.jobs.find((x) => x.pid === p.id && x.feature === j.feature) !== j
  )
    return "A newer operation supersedes this one.";
  if (j.remove) return "Review resource removal again in project settings.";
  if (j.release) {
    const r = p.releases.find((x) => x.id === j.release);
    if (
      !r ||
      !p.apps.some((a) => a.id === r.app && a.rights.includes("Deploy"))
    )
      return "Deployment target unavailable.";
    return deploy(
      p,
      { ...r, id: id(), at: Date.now(), trigger: "Retry", status: "Building" },
      j.attempt + 1,
    );
  }
  if (j.feature && p.caps[j.feature] === "Ready" && !j.remove)
    return "Capability already enabled.";
  return start(p, j.action, {
    attempt: j.attempt + 1,
    feature: j.feature,
    remove: j.remove,
  });
}

export function deploy(p: Project, r: Release, attempt = 1) {
  const error = start(p, "Deploy " + p.apps.find((a) => a.id === r.app)?.name, {
    release: r.id,
    attempt,
  });
  if (error) return error;
  p.releases.unshift(r);
  save();
}
