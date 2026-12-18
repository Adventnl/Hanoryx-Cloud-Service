export const features = [
  "Database",
  "Authentication",
  "REST API",
  "Storage",
  "Repository",
  "Development",
] as const;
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
  id: string;
  name: string;
  created: number;
  archived: boolean;
  logo: number;
  caps: Partial<Record<Feature, State>>;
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
export const id = () => crypto.randomUUID().slice(0, 8);
export const age = (ms: number) => Date.now() - ms;
export const ago = (at: number) => {
  const sec = Math.max(0, Math.floor(age(at) / 1000));
  return sec < 60
    ? "Just now"
    : sec < 3600
      ? Math.floor(sec / 60) + "m ago"
      : sec < 86400
        ? Math.floor(sec / 3600) + "h ago"
        : Math.floor(sec / 86400) + "d ago";
};
export const file = (name: string, body: string): CloudFile => ({
  name,
  body,
  size: new Blob([body]).size,
  modified: Date.now(),
});
export const roles = ["Start", "Stop", "Restart", "Deploy"];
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
export const owner = "adventnl@hanoryx.com";
const names = [
  "Athenaeum",
  "Musebase",
  "Hanoryx Web",
  "Echo AI",
  "Core",
  "Day Atlas",
];
function seedProject(name: string, i: number) {
  const p = workspace(name, i + 1),
    slug = name.toLowerCase().replaceAll(" ", "-"),
    now = Date.now();
  p.created = now - (32 + i) * 86400000;
  p.repo = "Adventnl/" + slug;
  p.caps = { Repository: "Ready", Development: "Ready" };
  p.files = [
    file(
      "README.md",
      "# " + name + "\n\nRun npm run dev to start the application.",
    ),
    file(
      "package.json",
      JSON.stringify(
        {
          name: slug,
          private: true,
          scripts: { dev: "vite", build: "vite build" },
        },
        null,
        2,
      ),
    ),
    file("src/main.ts", 'export const title = "' + name + '"'),
    file("src/styles.css", "html { color-scheme: light dark; }"),
  ];
  p.apps = [
    app(
      slug,
      i === 2 ? "Workers Static Assets" : i % 2 ? "Docker" : "systemd",
      3100 + i,
    ),
  ];
  if (i < 2) p.apps.push(app(slug + "-api", "Docker", 4100 + i));
  p.routes = [
    {
      host: [
        "wiki.hanoryx.com",
        "musebase.net",
        "hanoryx.com",
        "echo.hanoryx.ts.net",
        "core.hanoryx.ts.net",
        "atlas.hanoryx.ts.net",
      ][i],
      app: p.apps[0].id,
      access: i < 3 ? "Cloudflare public" : "Tailscale Serve",
      port: 3100 + i,
    },
  ];
  p.auto = i < 3;
  if (i !== 2 && i !== 5) {
    Object.assign(p.caps, {
      Database: "Ready",
      Authentication: "Ready",
      "REST API": "Ready",
      Storage: "Ready",
    });
    Object.assign(p.auth, {
      sender: "accounts@" + slug + ".example",
      verified: true,
      registration: i === 0,
    });
    p.users = [
      "Amelia Chen",
      "Jonas Bell",
      "Luca Moore",
      "Tao Lin",
      "Ella Brooks",
      "Max Park",
    ].map((n, k) => ({
      email: n.split(" ")[0].toLowerCase() + "@" + slug + ".example",
      id: id(),
      last: now - (k + 1) * 890000,
      status: k === 5 ? "Invited" : "Active",
    }));
    p.tables = [
      {
        name: "profiles",
        cols: {
          id: "uuid",
          email: "text",
          plan: "text",
          created_at: "timestamp",
        },
        rls: true,
        policies: [
          {
            name: "Read own profile",
            role: "authenticated",
            action: "SELECT",
            using: "auth.uid() = id",
          },
        ],
        rows: p.users.map((u, k) => ({
          id: u.id,
          email: u.email,
          plan: k % 2 ? "Free" : "Pro",
          created_at: new Date(p.created + 86400000 * k)
            .toISOString()
            .slice(0, 10),
        })),
      },
      {
        name: ["documents", "tracks", "articles", "messages", "devices"][i],
        cols: { id: "integer", title: "text", published: "boolean" },
        rls: false,
        policies: [],
        rows: Array.from({ length: 148 }, (_, k) => ({
          id: String(k + 1),
          title: name + " • " + (k + 1),
          published: String(k % 3 > 0),
        })),
      },
    ];
    p.buckets = [
      {
        name: "media",
        public: false,
        files: [
          file("manifest.json", '{"project":"' + name + '"}'),
          file("credits.txt", "Created for " + name),
        ],
      },
      { name: "avatars", public: true, files: [] },
    ];
    p.secrets = ["SMTP_PASSWORD", "GITHUB_TOKEN", "SESSION_KEY"].map(
      (n, k) => ({
        name: n,
        at: p.created,
        version: k + 1,
        targets: [p.apps[0].id],
      }),
    );
  }
  p.sessions = [
    {
      id: id(),
      title: "Review " + name + " build configuration",
      state: "Completed",
      events: [
        "Inspect the build configuration",
        "Read package.json",
        "The build runs vite build. Output goes to dist/.",
      ],
      thread: id(),
      changed: [],
      start: now - (i + 1) * 7200000,
    },
  ];
  return p;
}
export function seed() {
  const projects = names.map(seedProject);
  const jobs: Job[] = [];
  const titles = [
    "Optimize search indexing",
    "Update artist profiles",
    "Refresh landing page",
    "Fix streaming response",
    "Improve session handling",
    "Add station filters",
    "Update dependencies",
    "Refactor navigation",
    "Tune query cache",
  ];
  for (let k = 0; k < 36; k++) {
    const p = projects[k % 6],
      a = p.apps[0],
      at =
        Date.now() -
        ([2, 18, 42, 65, 115, 168][k % 6] + Math.floor(k / 6) * 335) * 60000;
    const status = k === 4 ? "Failed" : "Ready";
    const r: Release = {
      id: id(),
      title: titles[k % titles.length],
      app: a.id,
      repo: p.repo,
      commit: id(),
      branch: p.branch,
      target: a.type,
      build: a.type.startsWith("Workers") ? "Cloudflare" : "Ubuntu",
      trigger: p.auto ? "GitHub" : "Manual",
      recipe: "npm run build",
      path: "dist",
      at,
      status,
    };
    p.releases.push(r);
    jobs.push({
      id: id(),
      pid: p.id,
      project: p.name,
      action: "Deploy " + a.name,
      at,
      status,
      steps: deploySteps,
      step: status === "Failed" ? 1 : 5,
      error:
        status === "Failed"
          ? "Build failed. Check the build command and retry."
          : undefined,
      release: r.id,
      attempt: 1,
    });
  }
  return {
    projects,
    jobs,
    staleSince: 0,
    email: owner,
    display: "Advent NL",
    seen: 0,
    limits: { builds: 2, sessions: 3, disk: 90 },
    failure: "None",
    inventory: [
      app("nginx.service", "systemd", 80),
      app("redis-cache", "Docker", 6379),
      app("metrics-exporter", "Docker", 9100),
    ].map((a) => ({ ...a, rights: [], ownership: "Discovered" })),
    installed: true,
  };
}
export const deploySteps = [
  "Resolve commit",
  "Build artifact",
  "Stage release",
  "Verify health",
  "Promote",
];

export const filesystems = [
  ["/", "128 GB", "58 GB", 55, "SSD"],
  ["/data", "16 TB", "11.8 TB", 26, "HDD"],
] as const;
