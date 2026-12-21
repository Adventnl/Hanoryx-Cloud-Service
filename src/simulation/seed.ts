import { deploySteps, owner } from "../domain/constants";
import { app, file, workspace } from "../domain/factories";
import type { Job, Project, Release } from "../domain/types";
import { id } from "../domain/values";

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

export function seed(): ReturnType<typeof emptySnapshot> {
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
    ...emptySnapshot(),
    projects,
    jobs,
    display: "Advent NL",
    inventory: [
      app("nginx.service", "systemd", 80),
      app("redis-cache", "Docker", 6379),
      app("metrics-exporter", "Docker", 9100),
    ].map((a) => ({ ...a, rights: [], ownership: "Discovered" })),
  };
}

export function emptySnapshot() {
  return {
    projects: [] as Project[],
    jobs: [] as Job[],
    staleSince: 0,
    email: owner,
    display: "Owner",
    seen: 0,
    limits: { builds: 2, sessions: 3, disk: 90 },
    failure: "None",
    inventory: [] as ReturnType<typeof app>[],
    installed: true,
  };
}
