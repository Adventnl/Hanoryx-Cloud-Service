import { roles } from "./constants";
import type { App, CloudFile, Project } from "./types";
import { id } from "./values";

export const file = (name: string, body: string): CloudFile => ({
  name,
  body,
  size: new Blob([body]).size,
  modified: Date.now(),
});

export function app(name: string, type: string, port: number): App {
  return {
    id: id(),
    name,
    type,
    port,
    state: "Running",
    rights: [...roles],
    ownership: "Owned",
    image:
      type === "Docker"
        ? "node:22-alpine"
        : type === "systemd"
          ? "/usr/bin/node server.js"
          : "Static assets",
    memory: 512,
    cpu: 1,
    policy: "On failure",
  };
}

export function workspace(name: string, logo = 0): Project {
  const domain =
    "https://" + name.toLowerCase().replace(/[^a-z0-9]/g, "") + ".example";
  return {
    id: id(),
    name,
    logo,
    created: Date.now(),
    updated: Date.now(),
    archived: false,
    caps: {},
    repo: "",
    branch: "main",
    auto: false,
    apps: [],
    routes: [],
    releases: [],
    files: [],
    buckets: [],
    secrets: [],
    sessions: [],
    tables: [],
    users: [],
    queries: [],
    key: 1,
    auth: {
      site: domain,
      redirect: domain + "/callback",
      sender: "",
      verified: false,
      registration: false,
      limit: 10,
      signing: 1,
    },
    rest: { role: "authenticated", schema: "public", limit: 1000 },
  };
}
