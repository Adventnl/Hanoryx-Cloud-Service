import type { features } from "./constants";

export type Feature = (typeof features)[number];

export type State =
  "Ready" | "Failed" | "Degraded" | "Unknown" | "Provisioning" | "Deleting";

export type App = {
  id: string;
  name: string;
  type: string;
  state: string;
  port: number;
  rights: string[];
  ownership: string;
  image: string;
  policy: string;
  memory: number;
  cpu: number;
};

export type Release = {
  id: string;
  title: string;
  app: string;
  repo: string;
  commit: string;
  branch: string;
  build: string;
  target: string;
  trigger: string;
  recipe: string;
  path: string;
  at: number;
  status: string;
  delivery?: string;
};

export type Endpoint = {
  host: string;
  app: string;
  access: string;
  port: number;
};

export type Table = {
  name: string;
  cols: Record<string, string>;
  rows: Record<string, string>[];
  rls: boolean;
  policies: { name: string; role: string; action: string; using: string }[];
};

export type CloudFile = {
  name: string;
  body: string;
  size: number;
  modified: number;
  type?: string;
};

export type Session = {
  id: string;
  title: string;
  state: string;
  events: string[];
  start: number;
  thread: string;
  changed: string[];
  preview?: { port: number; expires: number };
  disconnected?: number;
};

export type Project = {
  bridge?: boolean;
  workload?: string;
  workloadReady?: boolean;
  id: string;
  name: string;
  created: number;
  archived: boolean;
  logo: number;
  caps: Partial<Record<Feature, State>>;
  runtime?: {
    services: Record<string, string>;
    disks?: string;
    offline?: boolean;
  };
  updated: number;
  repo: string;
  branch: string;
  auto: boolean;
  apps: App[];
  releases: Release[];
  routes: Endpoint[];
  files: CloudFile[];
  buckets: { name: string; public: boolean; files: CloudFile[] }[];
  secrets: { name: string; version: number; targets: string[]; at: number }[];
  sessions: Session[];
  tables: Table[];
  auth: {
    site: string;
    redirect: string;
    sender: string;
    verified: boolean;
    registration: boolean;
    limit: number;
    signing: number;
  };
  users: { id: string; email: string; status: string; last: number }[];
  key: number;
  rest: { schema: string; role: string; limit: number };
  queries: string[];
};

export type Job = {
  id: string;
  pid: string;
  project: string;
  action: string;
  at: number;
  status: string;
  steps: string[];
  step: number;
  error?: string;
  feature?: Feature;
  release?: string;
  remove?: boolean;
  attempt: number;
  fail?: string;
};
