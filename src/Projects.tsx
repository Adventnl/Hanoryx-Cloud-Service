import { useState } from "react";
import {
  ArrowRight,
  Plus,
  Database,
  Users,
  Braces,
  HardDrive,
  GitBranch,
  Terminal,
  Box,
  Settings2,
} from "lucide-react";
import { db, route, go, audit, start, busy } from "./store";
import { features, workspace, ago, type Project, type Feature } from "./model";
import {
  Head,
  Button,
  show,
  Panel,
  Line,
  Status,
  Empty,
  Info,
  List,
  Clipboard,
  Tabs,
  confirmAction,
} from "./ui";

import { Chart, Range } from "./Chart";
import { ReleaseLine, releases, newApp } from "./Runtime";

const logos = [
  <path
    d="M6 9l10-6 10 6v14l-10 6-10-6zM6 9l10 7 10-7M16 16v13"
    fill="none"
    stroke="white"
    strokeWidth="2"
  />,
  <path d="M3 26 15 5h4l11 21h-6L17 12 9 26zm10 0 4-8 4 8z" />,
  <g stroke="white" strokeWidth="3" strokeLinecap="round">
    <path d="M6 15v6m5-12v16m5-20v17m5-12v16m5-15v7" />
  </g>,
  null,
  <g fill="none" stroke="white" strokeWidth="2">
    {[0, 60, 120].map((x) => (
      <ellipse
        key={x}
        cx="16"
        cy="16"
        rx="12"
        ry="5"
        transform={"rotate(" + x + " 16 16)"}
      />
    ))}
  </g>,
  <path d="m3 12 13-8 13 8-13 8zm0 6 3-2 10 6 10-6 3 2-13 8z" />,
  <path d="M4 24 14 7l4 7 3-5 8 15H4Z" />,
];
export function Logo({ p }: { p: Project }) {
  return p.logo === 3 ? (
    <img className="projectLogo" src="/mark.webp" alt="" />
  ) : (
    <svg
      className="projectLogo"
      style={{
        background: [
          "#505967",
          "#17181c",
          "#7554ef",
          "#c00",
          "#2878ee",
          "#f57622",
          "#0c987b",
        ][p.logo],
      }}
      viewBox="0 0 32 32"
      fill="white"
    >
      {logos[p.logo]}
    </svg>
  );
}
function validate(name: string, p?: Project) {
  if (!name.trim() || name.length > 48) return "Use 1–48 characters.";
  if (
    db.projects.some(
      (x) => x !== p && x.name.toLowerCase() === name.trim().toLowerCase(),
    )
  )
    return "This project name is in use.";
}
export function newProject() {
  show({
    title: "New project",
    fields: [
      { label: "Project name", placeholder: "My project" },
      { label: "Owner", value: db.email, readonly: true },
    ],
    body: (
      <p>Start with an empty workspace. Add services when you need them.</p>
    ),
    submit: "Create project",
    run: (v) => {
      const name = v["Project name"].trim(),
        error = validate(name);
      if (error) return error;
      const p = workspace(name);
      db.projects.unshift(p);
      audit(p, "Project created");
      go("overview", p);
    },
  });
}
function projectStatus(p: Project) {
  const states = Object.values(p.caps);
  return p.archived
    ? "Archived"
    : states.find((s) => s !== "Ready") ||
        (p.apps.some((a) => a.state === "Stopped")
          ? "Stopped"
          : states.length || p.apps.length
            ? "Healthy"
            : "Empty");
}
function ProjectMap({ projects }: { projects: Project[] }) {
  return (
    <section className="projectMap" aria-label="Project shortcuts">
      <div className="projectGlobe" data-globe-dock />
      {projects.slice(0, 6).map((project, i) => (
        <button
          key={project.id}
          className={i < 3 ? "node" : "node rightNode"}
          style={{ gridRow: (i % 3) + 1, gridColumn: i < 3 ? 1 : 3 }}
          onClick={() => go("overview", project)}
        >
          <Logo p={project} />
          <span>
            <strong>{project.name}</strong>
            <Status value={projectStatus(project)} />
          </span>
        </button>
      ))}
    </section>
  );
}
export function ProjectLine({
  p,
  compact = false,
}: {
  p: Project;
  compact?: boolean;
}) {
  const states = Object.values(p.caps);
  const status = projectStatus(p);
  return (
    <Line
      icon={<Logo p={p} />}
      title={p.name}
      sub={p.routes[0]?.host || p.repo || "prj_" + p.id}
      onClick={() => go("overview", p)}
    >
      {!compact && (
        <span className="dim optional">
          {p.apps.length} apps · {states.length} capabilities
        </span>
      )}
      <Status value={status} />
    </Line>
  );
}
export function Projects() {
  const [tab, set] = useState("Active");
  return (
    <>
      <Head title="Projects">
        <Button primary icon={Plus} onClick={newProject}>
          New project
        </Button>
      </Head>
      <Tabs items={["Active", "Archived"]} value={tab} change={set} />
      <Panel>
        <List
          rows={db.projects.filter((p) => p.archived === (tab === "Archived"))}
          placeholder="Search projects"
          search={(p) => p.name + p.id + p.repo}
          empty={"No " + tab.toLowerCase() + " projects"}
        >
          {(p) => <ProjectLine p={p} key={p.id} />}
        </List>
      </Panel>
    </>
  );
}
export const destinations: Record<Feature, string> = {
  Database: "database",
  Authentication: "auth",
  "REST API": "rest",
  Storage: "storage",
  Repository: "repository",
  Development: "development",
};
const specs = {
  Database: [
    "PostgreSQL 16 · Dedicated database, admin and runtime roles",
    "32 MB RAM · 20 connections · SSD",
    Database,
  ],
  Authentication: [
    "Private email registration · Separate signing key",
    "48 MB RAM · 5 connections",
    Users,
  ],
  "REST API": [
    "PostgREST · Public schema with role checks",
    "25 MB RAM · 5 connections",
    Braces,
  ],
  Storage: [
    "Dedicated bucket namespace and metadata",
    "84 MB RAM · HDD",
    HardDrive,
  ],
  Repository: [
    "Authorized GitHub repository",
    "Read access · No builds",
    GitBranch,
  ],
  Development: [
    "Restricted Ubuntu workspace",
    "1 GB RAM during sessions",
    Terminal,
  ],
} as const;
export function enable(p: Project, f: Feature): void {
  const prereq = ["Authentication", "REST API", "Storage"].includes(f)
    ? "Database"
    : undefined;
  if (prereq && p.caps[prereq] !== "Ready")
    return confirmAction(
      "Database required",
      <p>
        Enable a database for {p.name} before adding {f}.
      </p>,
      () => enable(p, prereq),
      "Review database",
      false,
    );
  const [desc, cost] = specs[f];
  show({
    title: "Enable " + f,
    fields:
      f === "Repository"
        ? [
            {
              label: "GitHub repository",
              placeholder: "owner/repository",
              pattern: "[A-Za-z0-9_.\\-]+/[A-Za-z0-9_.\\-]+",
            },
            { label: "Branch", value: "main" },
          ]
        : [],
    body: (
      <Info
        rows={{
          Project: p.name,
          Location:
            f === "Repository" ? "GitHub" : "hanoryx-server · Auckland, NZ",
          Resources: desc,
          "Estimated use": cost,
          ...(f === "Database"
            ? {
                Cluster: "hc-main · shared · 58 GB free",
                Preflight: "Extensions and roles compatible",
              }
            : {}),
        }}
      />
    ),
    submit: "Enable " + f,
    run: (v) => {
      if (busy(p)) return "Wait for the current operation to finish.";
      if (f === "Repository") {
        p.repo = v["GitHub repository"];
        p.branch = v.Branch;
      }
      return start(p, "Enable " + f, { feature: f });
    },
  });
}
export function disable(p: Project, f: Feature) {
  if (
    f === "Database" &&
    ["Authentication", "Storage", "REST API"].some((k) => p.caps[k as Feature])
  )
    return show({
      title: "Database in use",
      body: "Remove dependent Auth, REST and Storage capabilities first.",
    });
  if (
    f === "Development" &&
    p.sessions.some((s) =>
      ["Running", "Applying", "Awaiting approval"].includes(s.state),
    )
  )
    return show({
      title: "Active session",
      body: "Cancel active sessions before removing the workspace.",
    });
  confirmAction(
    "Remove " + f + "?",
    <p>
      {p.name} will lose its {f} configuration and related data. This cannot be
      undone.
    </p>,
    () => start(p, "Remove " + f, { feature: f, remove: true }),
    "Remove",
  );
}
export function Capabilities({ p }: { p: Project }) {
  return (
    <Panel title="Capabilities">
      {features.map((f) => {
        const state = p.caps[f],
          Icon = specs[f][2];
        return (
          <Line
            key={f}
            icon={<Icon />}
            title={f}
            sub={specs[f][0]}
            onClick={() => (state ? go(destinations[f], p) : enable(p, f))}
          >
            {state ? <Status value={state} /> : <Plus size={16} />}
          </Line>
        );
      })}
    </Panel>
  );
}
export function projectSettings(p: Project) {
  return (
    <>
      <Panel title="Project details">
        <Line icon={<Logo p={p} />} title={p.name} sub={"prj_" + p.id}>
          <Clipboard text={p.id} />
          <Button
            disabled={p.archived}
            onClick={() =>
              show({
                title: "Rename project",
                fields: [{ label: "Name", value: p.name }],
                run: (v) => {
                  const err = validate(v.Name, p);
                  if (err) return err;
                  p.name = v.Name.trim();
                  audit(p, "Project renamed");
                },
              })
            }
          >
            Rename
          </Button>
        </Line>
        <Info
          rows={{
            Owner: db.email,
            Created: new Date(p.created).toLocaleString(),
            Observed: ago(p.updated),
          }}
        />
      </Panel>
      <Panel title="Lifecycle">
        <Line
          title={p.archived ? "Restore project" : "Archive project"}
          sub="Applications keep running while management is paused."
        >
          <Button
            disabled={busy(p)}
            onClick={() =>
              confirmAction(
                p.archived ? "Restore project?" : "Archive project?",
                p.name,
                () => {
                  p.archived = !p.archived;
                  audit(
                    p,
                    p.archived ? "Project archived" : "Project restored",
                  );
                  go("overview", p);
                },
                p.archived ? "Restore" : "Archive",
                false,
              )
            }
          >
            {p.archived ? "Restore" : "Archive"}
          </Button>
        </Line>
        <Line
          title="Delete project"
          sub="Review resources and permanent data loss."
        >
          <Button
            danger
            disabled={busy(p)}
            onClick={() =>
              show({
                title: "Delete " + p.name + "?",
                body: (
                  <Info
                    rows={{
                      "Remove permanently": [
                        ...p.apps
                          .filter((a) => a.ownership === "Owned")
                          .map((a) => a.name),
                        ...Object.keys(p.caps),
                        p.files.length + " files",
                        p.secrets.length + " secrets",
                        p.routes.length + " routes",
                      ].join(", "),
                      "Unlink and preserve":
                        p.apps
                          .filter((a) => a.ownership !== "Owned")
                          .map((a) => a.name)
                          .join(", ") || "None",
                      "Shared · preserved":
                        "PostgreSQL cluster, host and GitHub repositories",
                    }}
                  />
                ),
                fields: [
                  { label: "Type the project name", placeholder: p.name },
                ],
                danger: true,
                submit: "Delete project",
                run: (v) => {
                  if (v["Type the project name"] !== p.name)
                    return "Name does not match.";
                  db.inventory.push(
                    ...p.apps
                      .filter((a) => a.ownership !== "Owned")
                      .map((a) => ({
                        ...a,
                        rights: [],
                        ownership: "Discovered",
                      })),
                  );
                  db.projects = db.projects.filter((a) => a !== p);
                  audit(p, "Project deleted");
                  go("projects");
                },
              })
            }
          >
            Delete
          </Button>
        </Line>
      </Panel>
    </>
  );
}
export function Overview() {
  const { p, projects } = route(),
    [range, set] = useState(1);
  const recent = releases().slice(0, 5);
  const all = (page: string) => (
    <button className="link" onClick={() => go(page, p)}>
      View all <ArrowRight size={14} />
    </button>
  );
  return (
    <>
      <Head title={p?.name || "Overview"}>
        <Range value={range} onChange={set} />
        {p ? (
          <>
            <Button
              icon={Settings2}
              title="Project settings"
              aria-label="Project settings"
              onClick={() => go("settings", p)}
            />
            <Button icon={Plus} primary onClick={() => newApp(p)}>
              New application
            </Button>
          </>
        ) : (
          <Button icon={Plus} primary onClick={newProject}>
            New project
          </Button>
        )}
      </Head>
      {p && (
        <div className="context">
          <Logo p={p} />
          <code>prj_{p.id}</code>
          <Clipboard text={p.id} />
          <span>Updated {ago(p.updated)}</span>
          <button className="link" onClick={() => go("operations", p)}>
            Operations <ArrowRight size={14} />
          </button>
        </div>
      )}
      {!p && projects.length > 0 && <ProjectMap projects={projects} />}
      {(!p || p.apps.length > 0) && (
        <Chart
          range={range}
          scope={p ? (p.logo + 2) * 0.05 : 1}
          empty={!projects.some((x) => x.apps.length)}
        />
      )}
      <div className="split">
        {p ? (
          <Capabilities p={p} />
        ) : (
          <Panel
            title={
              <>
                Projects <span className="count">{projects.length}</span>
              </>
            }
            action={all("projects")}
          >
            {projects.slice(0, 5).map((x) => (
              <ProjectLine key={x.id} p={x} compact />
            ))}
            {!projects.length && <Empty title="No projects" />}
          </Panel>
        )}
        <div className="stack">
          {p && (
            <Panel title="Applications" action={all("applications")}>
              {p.apps.map((a) => (
                <Line
                  key={a.id}
                  title={a.name}
                  sub={a.type}
                  icon={<Box />}
                  onClick={() => go("applications", p, a.id)}
                >
                  <Status value={a.state} />
                </Line>
              ))}
              {!p.apps.length && (
                <Line
                  title="Add a runtime"
                  sub="Docker, systemd or Cloudflare"
                  onClick={() => newApp(p)}
                />
              )}
            </Panel>
          )}
          <Panel title="Recent deployments" action={all("deployments")}>
            {recent.map(({ p, r }) => (
              <ReleaseLine p={p} r={r} key={r.id} compact />
            ))}
            {!recent.length && (
              <Line
                title="New deployment"
                onClick={() => go("deployments", p)}
              />
            )}
          </Panel>
          {p && (
            <Panel title="Connections">
              {(["networking", "files", "secrets"] as const).map((page, i) => (
                <Line
                  key={page}
                  title={["Networking", "Files", "Secrets"][i]}
                  onClick={() => go(page, p)}
                />
              ))}
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
