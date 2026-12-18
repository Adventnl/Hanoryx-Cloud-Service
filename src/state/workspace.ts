import { simulator, type Snapshot, StaleSnapshot } from "../simulation/client";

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
