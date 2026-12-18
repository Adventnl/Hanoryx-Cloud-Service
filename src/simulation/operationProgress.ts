import type { Job, Project } from "../domain/types";
import { age } from "../domain/values";
import type { Snapshot } from "./client";

function finish(j: Job, p: Project, status: string) {
  j.status = status;
  const f = j.feature;
  if (f) {
    if (status === "Ready") {
      if (j.remove) {
        delete p.caps[f];
        if (f === "Database") {
          p.tables = [];
          p.queries = [];
        }
        if (f === "Authentication") {
          p.users = [];
          p.auth.registration = false;
          p.auth.verified = false;
        }
        if (f === "Storage") p.buckets = [];
        if (f === "Development") p.sessions = [];
        if (f === "Repository") {
          p.repo = "";
          p.auto = false;
        }
      } else p.caps[f] = "Ready";
    } else if (j.remove) p.caps[f] = "Ready";
    else if (status === "Canceled") delete p.caps[f];
    else
      p.caps[f] =
        status === "Unknown"
          ? "Unknown"
          : status === "Partially applied"
            ? "Degraded"
            : "Failed";
  }
  const r = p.releases.find((r) => r.id === j.release);
  if (r) {
    r.status = status;
    const a = p.apps.find((a) => a.id === r.app);
    if (a && status === "Ready") {
      a.state = "Running";
      if (!p.routes.some((x) => x.app === a.id))
        p.routes.push({
          app: a.id,
          port: a.port,
          host: a.name + "-" + p.id + ".hanoryx.ts.net",
          access: "Tailscale Serve",
        });
    }
  }
  p.updated = Date.now();
}

export function advanceOperations(snapshot: Snapshot) {
  let changed = false;
  for (const j of snapshot.jobs) {
    if (!["Running", "Canceling"].includes(j.status)) continue;
    const p = snapshot.projects.find((x) => x.id === j.pid);
    if (!p) continue;
    const n = Math.min(j.steps.length, Math.floor(age(j.at) / 1280));
    if (j.status === "Canceling") finish(j, p, "Canceled");
    else if (j.step === n) continue;
    else if (j.fail && j.fail !== "None" && n >= 2) {
      j.error =
        j.fail === "Provider timeout"
          ? "Provider unavailable. Last observation is stale. Retry to check again."
          : j.fail + ". Check configuration and retry.";
      j.step = j.fail === "Health check failed" ? j.steps.length - 1 : 1;
      finish(
        j,
        p,
        j.fail === "Provider timeout"
          ? "Unknown"
          : j.fail === "Health check failed"
            ? "Partially applied"
            : "Failed",
      );
    } else {
      j.step = n;
      if (n === j.steps.length) finish(j, p, "Ready");
    }
    changed = true;
  }
  return changed;
}
