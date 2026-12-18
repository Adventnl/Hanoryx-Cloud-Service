import { useSyncExternalStore } from "react";
import { simulator, StaleSnapshot, type Snapshot } from "./client";
import {
  id,
  deploySteps,
  age,
  file,
  type Project,
  type Job,
  type Feature,
  type Release,
} from "./model";

export const db = simulator.load();
export let externalVersion = 0;
function refresh(next: Snapshot) {
  Object.assign(db, next);
  externalVersion++;
  render();
}
simulator.subscribe(refresh);
let revision = 0;
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export const useCloud = () => useSyncExternalStore(subscribe, () => revision);
export function render() {
  revision++;
  listeners.forEach((fn) => fn());
}
export let toast = "";
let timer = 0;
export function notify(message: string) {
  toast = message;
  clearTimeout(timer);
  timer = window.setTimeout(() => {
    toast = "";
    render();
  }, 3500);
  render();
}
export function save(message?: string) {
  try {
    simulator.persist(db);
  } catch (error) {
    refresh(simulator.load());
    notify(
      error instanceof StaleSnapshot
        ? "Workspace changed in another tab. Try again."
        : "Browser storage full. Remove files and retry.",
    );
    return;
  }
  message ? notify(message) : render();
}
export function route() {
  const [pid = "all", page = "overview", detail = "", tab = ""] = location.hash
    .slice(2)
    .split("/")
    .map((x) => {
      try {
        return decodeURIComponent(x);
      } catch {
        return "";
      }
    });
  const p = db.projects.find((x) => x.id === pid);
  return {
    pid: pid || "all",
    page,
    detail,
    tab,
    p,
    projects: p ? [p] : db.projects.filter((x) => !x.archived),
  };
}
export function go(page = "overview", p?: Project, detail = "", tab = "") {
  location.hash =
    "/" +
    [p?.id || "all", page, encodeURIComponent(detail), encodeURIComponent(tab)]
      .join("/")
      .replace(/\/+$/, "");
}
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
function tick() {
  let changed = false;
  for (const j of db.jobs) {
    if (!["Running", "Canceling"].includes(j.status)) continue;
    const p = db.projects.find((x) => x.id === j.pid);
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
  for (const p of db.projects)
    for (const s of p.sessions) {
      const t = age(s.start);
      if (s.state === "Canceling") {
        s.state = "Canceled";
        s.events.push("Execution canceled.");
      } else if (s.state === "Running" && t > 3200) {
        s.events.push(
          "Read project files",
          "Proposed change to docs/review.md. Awaiting approval.",
        );
        s.state = "Awaiting approval";
      } else if (s.state === "Applying" && t > 2200) {
        s.events.push(
          "Updated docs/review.md",
          "Checks passed. Review the change in Files.",
        );
        s.state = "Completed";
        s.changed = ["docs/review.md"];
        const doc = p.files.find((x) => x.name === s.changed[0]);
        if (doc) Object.assign(doc, file(doc.name, doc.body + "\n" + s.title));
        else p.files.push(file(s.changed[0], "# Review\n" + s.title));
      } else if (s.state === "Awaiting approval" && t > 300000) {
        s.state = "Interrupted";
        s.events.push("Approval expired. Resume to continue.");
      } else if (s.preview && s.preview.expires < Date.now()) {
        delete s.preview;
        s.events.push("Preview expired.");
      } else continue;
      changed = true;
    }
  if (changed) save();
}
setInterval(tick, 500);
tick();
