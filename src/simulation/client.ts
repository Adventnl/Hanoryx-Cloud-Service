import { seed } from "./seed";

export type Snapshot = ReturnType<typeof seed>;

export interface ConsoleClient {
  load(): Snapshot;
  persist(snapshot: Snapshot): void;
  subscribe(callback: (next: Snapshot) => void): () => void;
}

const key = "hanoryx.ui.v1";

let version: string | null = null;

export class StaleSnapshot extends Error {}

// The simulator uses one versioned snapshot per browser origin. Production
// adapters must authorize individual commands instead of accepting snapshots.
export const simulator: ConsoleClient = {
  load() {
    version = localStorage.getItem(key);
    if (version) {
      try {
        return JSON.parse(version);
      } catch {
        throw new Error("Could not read the saved workspace.");
      }
    }
    const state = seed();
    this.persist(state);
    return state;
  },
  persist(snapshot) {
    if (localStorage.getItem(key) !== version) throw new StaleSnapshot();
    const next = JSON.stringify(snapshot);
    localStorage.setItem(key, next);
    version = next;
  },
  subscribe(callback) {
    const update = (event: StorageEvent) => {
      if (event.key === key && localStorage.getItem(key) !== version)
        callback(this.load());
    };
    window.addEventListener("storage", update);
    return () => window.removeEventListener("storage", update);
  },
};
