import { request } from "../api/client";
import type { Project } from "../domain/types";

export const names = {
  web: "Web app or API",
  worker: "Background worker",
  service: "Custom container",
  site: "Static site",
  backend: "Managed backend",
  bridge: "Proton Mail Bridge",
};
export type Kind = keyof typeof names;
export const services = {
  database: "PostgreSQL",
  auth: "Authentication",
  rest: "REST API",
  storage: "Object storage",
};
export type Service = keyof typeof services;
export const order = Object.keys(services) as Service[];
export type Detection = {
  repository: string;
  commit: string;
  evidence: string[];
  kind: Kind;
  image: string;
  port?: number;
  suggestions: Service[];
  files?: Record<string, string>;
};
export type Traffic = {
  minutes: {
    t: number;
    total: number;
    failed: number;
    denied: number;
    ms: number;
    cpu?: number;
    memory?: number;
  }[];
  events: {
    at: number;
    route: string;
    method: string;
    code: number;
    ms: number;
  }[];
};
export type App = {
  traffic?: Traffic;
  builds?: { state: string; run?: number; sha: string; at: number }[];
  id?: string;
  name?: string;
  state: string;
  version: string;
  candidate?: string;
  deployed?: string;
  started: string;
  restarts: number;
  port?: string;
  imap?: boolean;
  smtp?: boolean;
  memory?: string;
  bytes: number;
  files?: number;
  writable?: number;
  setup?: boolean;
  health?: string;
  config?: {
    kind: Kind;
    memory: number;
    repository: string;
    domain?: string;
    mount: string;
    configMount?: string;
    chown?: boolean;
    udp?: number[];
    cpu?: number;
    grace?: number;
    restart?: string;
    probePath?: string;
    ports: number[];
    secrets: string[];
  };
  mounts?: { path: string; bytes: number }[];
  datagrams?: { internal: number; host?: string }[];
  endpoints?: { host?: string; internal: number; listening: boolean }[];
};

export async function call<T>(
  p: Project,
  action: string,
  params: Record<string, unknown> = {},
) {
  const result = await request<{ data: T }>("/projects/" + p.id + "/backend", {
    method: "POST",
    retryRead: ["hosting", "activity", "web", "usage", "status"].includes(
      action,
    ),
    headers: { "idempotency-key": crypto.randomUUID() },
    body: JSON.stringify({ ...params, action }),
  });
  return result.data;
}
export function repository(value: string) {
  const repo = value
    .trim()
    .replace(/^https:\/\/github\.com\//i, "")
    .replace(/\/$/, "")
    .replace(/\.git$/i, "")
    .toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_][a-z0-9._-]{0,99}$/.test(repo))
    throw Error("Enter a public GitHub URL or owner/repository.");
  return repo;
}
export function privatePorts(input: string, kind: Kind) {
  if (kind === "worker") return [];

  if (!input.trim() && kind !== "web") return [];
  const ports = input.split(",").map((p) => p.trim());
  if (
    ports.length > 10 ||
    ports.some(
      (p) => !/^\d{1,5}$/.test(p) || Number(p) < 1 || Number(p) > 65535,
    ) ||
    new Set(ports.map(Number)).size !== ports.length
  )
    throw Error(
      "Enter up to ten distinct TCP ports from 1 to 65535, separated by commas.",
    );
  return ports.map(Number);
}
export function dependencies(selected: Service[]) {
  return order.filter(
    (key) =>
      selected.includes(key) ||
      (key === "database" && selected.length > 0) ||
      (key === "auth" && selected.includes("storage")),
  );
}
export function checkImage(image: string) {
  if (
    !/^(ghcr\.io|docker\.io)\/[a-z0-9][a-z0-9._/-]{1,200}(:[\w.-]{1,128}|@sha256:[0-9a-f]{64})$/.test(
      image,
    )
  )
    throw Error(
      "Supply a tagged or digest-pinned public image from ghcr.io or docker.io.",
    );
}

export type Plan = {
  id: string;
  image: string;
  created: number;
  artifact: string;
  bindings: Record<string, number>;
  config: NonNullable<App["config"]>;
  port: number;
};
export function scoped<T>(
  p: Project,
  workload: string | undefined,
  action: string,
  params: Record<string, unknown> = {},
) {
  return workload && workload !== p.id
    ? call<T>(p, "workload", { workload, request: { action, ...params } })
    : call<T>(p, action, params);
}
