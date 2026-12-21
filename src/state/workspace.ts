import type { Project as ApiProject } from "../api/client";
import { workspace } from "../domain/factories";
import { simulator, type Snapshot, StaleSnapshot } from "../simulation/client";
import { emptySnapshot } from "../simulation/seed";

export const demoMode = import.meta.env.MODE === "demo";
export const db = demoMode ? simulator.load() : emptySnapshot();

export function upsertProject(project: ApiProject) {
  const current = db.projects.find((p) => p.id === project.id);
  if (current) {
    current.name = project.name;
    return current;
  }
  const created = project.created_at * 1000;
  const p = {
    ...workspace(project.name, parseInt(project.id.slice(0, 2), 16) % 6),
    id: project.id,
    bridge: project.bridge,
    created,
    updated: created,
  };
  db.projects.push(p);
  return p;
}

export let externalVersion = 0;

function refresh(next: Snapshot) {
  Object.assign(db, next);
  externalVersion++;
  render();
}

if (demoMode) simulator.subscribe(refresh);

let revision = 0;

const listeners = new Set<() => void>();

export function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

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
  if (!demoMode) return;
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

export const getRevision = () => revision;
