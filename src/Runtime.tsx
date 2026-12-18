import { useState } from "react";
import {
  Box,
  Cloud,
  GitBranch,
  Plus,
  Server,
  Check,
  CircleX,
  LoaderCircle,
  Play,
  RotateCw,
  Square,
  History,
  Globe,
} from "lucide-react";
import { db, go, route, audit, busy, deploy, notify } from "./store";
import {
  app,
  roles,
  id,
  ago,
  deploySteps,
  type App,
  type Release,
  type Project,
} from "./model";
import {
  Button,
  Head,
  Panel,
  show,
  chooseProject,
  confirmAction,
  Info,
  Line,
  List,
  Status,
  Tabs,
  Select,
  Empty,
  inspect,
  Clipboard,
} from "./ui";
import { enable } from "./Projects";

const targets = ["systemd", "Docker", "Workers Static Assets"];
const portField = { label: "Port", type: "number", min: 1024, max: 65535 };
export function newApp(p: Project, next?: (a: App) => void) {
  show({
    title: "New application",
    fields: [
      {
        label: "Name",
        pattern: "[a-z][a-z0-9\\-]{0,39}",
        hint: "Lowercase letters, digits and hyphens",
      },
      { label: "Runtime", options: targets },
      {
        ...portField,
        value: String(
          3200 + db.projects.reduce((n, x) => n + x.apps.length, 0),
        ),
      },
    ],
    body: (v) => (
      <Info
        rows={{
          Project: p.name,
          Runtime:
            v.Runtime === targets[2] ? "Cloudflare edge" : "Ubuntu · Auckland",
          Access: "Private",
          Resources:
            v.Runtime === targets[2] ? "Static assets only" : "1 CPU · 512 MB",
        }}
      />
    ),
    submit: "Create application",
    run: (v) => {
      if (p.apps.some((a) => a.name === v.Name)) return "Name already in use.";
      if (db.projects.some((x) => x.apps.some((a) => a.port === +v.Port)))
        return "Port in use. Select another port.";
      const a = app(v.Name, v.Runtime, +v.Port);
      a.state = "Stopped";
      p.apps.unshift(a);
      audit(p, "Created " + a.name);
      if (next) next(a);
      else go("applications", p, a.id);
    },
  });
}
function permissions(p: Project, a: App) {
  show({
    title: "Manage permissions",
    fields: roles.map((label) => ({
      label,
      options: ["Deny", "Allow"],
      value: a.rights.includes(label) ? "Allow" : "Deny",
    })),
    body: (
      <Info
        rows={{
          Service: a.name,
          Owner: "Host administrator",
          Dependencies: a.type,
          Change: "Grant selected controls only",
          Rollback: "Revoke permissions or unlink",
        }}
      />
    ),
    submit: "Apply permissions",
    run: (v) => {
      a.rights = roles.filter((x) => v[x] === "Allow");
      a.ownership = a.rights.length ? "Managed" : "Linked";
      audit(p, "Permissions updated for " + a.name);
    },
  });
}
export function Inventory() {
  return (
    <Panel title="Discovered services">
      {db.inventory.map((a) => (
        <Line
          key={a.id}
          title={a.name}
          sub={a.type + " · port " + a.port + " · Read only"}
          icon={<Server />}
        >
          <Status value={a.state} />
          <Button
            onClick={() =>
              chooseProject((p) =>
                confirmAction(
                  "Link " + a.name + "?",
                  <p>Show this service in {p.name} with read-only access.</p>,
                  () => {
                    db.inventory = db.inventory.filter((x) => x !== a);
                    a.ownership = "Linked";
                    p.apps.push(a);
                    audit(p, "Linked " + a.name);
                    go("applications", p, a.id);
                  },
                  "Link service",
                  false,
                ),
              )
            }
          >
            Link
          </Button>
        </Line>
      ))}
      {!db.inventory.length && <Empty title="All services linked" />}
    </Panel>
  );
}
function service(p: Project, a: App, action: string) {
  confirmAction(
    action + " " + a.name + "?",
    p.name + " · " + a.type + " · :" + a.port,
    () => {
      if (busy(p)) return "Wait for the running operation.";
      a.state = action === "Stop" ? "Stopped" : "Running";
      audit(p, action + " · " + a.name);
    },
    action,
    action === "Stop",
  );
}
export function Applications() {
  const { p, projects, detail } = route();
  const a = p?.apps.find((x) => x.id === detail);
  const [tab, set] = useState("Overview");
  if (detail && (!p || !a)) return <Empty title="Application unavailable" />;
  if (p && a) {
    const releases = p.releases.filter((x) => x.app === a.id);
    const live = releases.find((r) => r.status === "Ready");
    const owned = a.ownership === "Owned",
      edge = a.type === targets[2];
    const remove = owned ? "Delete" : "Unlink";
    return (
      <>
        <Head title={a.name} back={() => go("applications", p)}>
          {a.rights.includes("Deploy") && (
            <Button primary onClick={() => newDeployment(p, a)}>
              Deploy
            </Button>
          )}
        </Head>
        <Tabs
          items={["Overview", "Deployments", "Logs", "Settings"]}
          value={tab}
          change={set}
        />
        {tab === "Overview" && (
          <>
            <Panel
              title={<Status value={a.state} />}
              action={
                <div className="actions">
                  {!edge &&
                    ["Start", "Stop", "Restart"]
                      .filter((op) => a.rights.includes(op))
                      .map((op, i) => (
                        <Button
                          key={op}
                          icon={[Play, Square, RotateCw][i]}
                          disabled={
                            busy(p) ||
                            (op === "Start") === (a.state === "Running")
                          }
                          onClick={() => service(p, a, op)}
                        >
                          {op}
                        </Button>
                      ))}
                </div>
              }
            >
              <Info
                rows={{
                  Project: p.name,
                  Ownership: a.ownership,
                  Runtime:
                    a.type +
                    " · " +
                    (edge ? "Cloudflare" : "Ubuntu · Auckland"),
                  Source: a.image,
                  Port: a.port,
                  "Restart policy": edge ? "Provider managed" : a.policy,
                  Health: a.state === "Running" ? "Passing" : "Unavailable",
                  CPU: a.state === "Running" && !edge ? "2.4%" : "Unavailable",
                  Memory:
                    a.state === "Running" && !edge
                      ? "128 MB / " + a.memory + " MB"
                      : "Unavailable",
                  Revision: live?.commit || "No release",
                }}
              />
            </Panel>
            <Panel
              title="Endpoints"
              action={
                <Button icon={Plus} onClick={() => endpoint(p, a)}>
                  Add route
                </Button>
              }
            >
              {p.routes
                .filter((x) => x.app === a.id)
                .map((x) => (
                  <Line
                    key={x.host}
                    title={x.host}
                    sub={x.access}
                    onClick={() => go("networking", p, x.host)}
                  />
                ))}
            </Panel>
          </>
        )}
        {tab === "Deployments" && (
          <Panel>
            {releases.length ? (
              releases.map((r) => <ReleaseLine key={r.id} r={r} p={p} />)
            ) : (
              <Empty title="No deployments" />
            )}
          </Panel>
        )}
        {tab === "Logs" && <Logs source={a.name} />}
        {tab === "Settings" && (
          <Panel title="Configuration">
            {owned ? (
              !edge && (
                <Line
                  title="Runtime limits"
                  sub={a.cpu + " CPU · " + a.memory + " MB"}
                >
                  <Button
                    onClick={() =>
                      show({
                        title: "Runtime configuration",
                        fields: [
                          {
                            label:
                              a.type === "Docker" ? "Image" : "Start command",
                            value: a.image,
                          },
                          {
                            label: "Restart policy",
                            options: ["On failure", "Always", "Never"],
                            value: a.policy,
                          },
                          {
                            label: "CPU",
                            type: "number",
                            min: 1,
                            max: 6,
                            value: String(a.cpu),
                          },
                          {
                            label: "Memory (MB)",
                            type: "number",
                            min: 128,
                            max: 8192,
                            value: String(a.memory),
                          },
                        ],
                        run: (v) => {
                          a.image = v.Image || v["Start command"];
                          a.policy = v["Restart policy"];
                          a.cpu = +v.CPU;
                          a.memory = +v["Memory (MB)"];
                          audit(p, "Runtime updated");
                        },
                      })
                    }
                  >
                    Edit
                  </Button>
                </Line>
              )
            ) : (
              <Line
                title="Management rights"
                sub={a.rights.join(", ") || "Read only"}
              >
                <Button onClick={() => permissions(p, a)}>Manage</Button>
              </Line>
            )}
            <Line title={remove + " application"}>
              <Button
                danger
                disabled={busy(p)}
                onClick={() =>
                  confirmAction(
                    remove + " " + a.name + "?",
                    owned
                      ? "Removes the runtime and its routes."
                      : "The host service will be preserved.",
                    () => {
                      p.apps = p.apps.filter((x) => x !== a);
                      p.routes = p.routes.filter((x) => x.app !== a.id);
                      p.secrets.forEach(
                        (s) =>
                          (s.targets = s.targets.filter((t) => t !== a.id)),
                      );
                      if (!owned)
                        db.inventory.push({
                          ...a,
                          ownership: "Discovered",
                          rights: [],
                        });
                      audit(p, remove + " " + a.name);
                      go("applications", p);
                    },
                    remove,
                  )
                }
              >
                {remove}
              </Button>
            </Line>
          </Panel>
        )}
      </>
    );
  }
  return (
    <>
      <Head title="Applications">
        <Button
          primary
          icon={Plus}
          onClick={() => chooseProject((x) => newApp(x))}
        >
          New application
        </Button>
      </Head>
      <Panel>
        <List
          rows={projects.flatMap((p) => p.apps.map((a) => ({ p, a })))}
          search={({ p, a }) => p.name + a.name + a.type}
          placeholder="Search applications"
          empty="No applications"
        >
          {({ p, a }) => (
            <Line
              key={a.id}
              title={a.name}
              icon={a.type === targets[2] ? <Cloud /> : <Box />}
              sub={p.name + " · " + a.type + " · " + a.ownership}
              onClick={() => go("applications", p, a.id)}
            >
              <Status value={a.state} />
            </Line>
          )}
        </List>
      </Panel>
      <Inventory />
    </>
  );
}

export function releases() {
  return route()
    .projects.flatMap((p) => p.releases.map((r) => ({ r, p })))
    .sort((a, b) => b.r.at - a.r.at);
}
export function ReleaseLine({
  r,
  p,
  compact = false,
}: {
  r: Release;
  p: Project;
  compact?: boolean;
}) {
  const ready = r.status === "Ready",
    building = r.status === "Building";
  return (
    <Line
      title={r.title}
      icon={
        <span
          aria-label={r.status}
          title={r.status}
          className={
            "releaseState " + (ready ? "ok" : building ? "building" : "bad")
          }
        >
          {ready ? (
            <Check size={13} strokeWidth={3} />
          ) : building ? (
            <LoaderCircle size={15} className="spin" />
          ) : (
            <CircleX size={16} />
          )}
        </span>
      }
      sub={
        <span className="commit">
          {p.name} <span>·</span> <GitBranch size={13} />
          {r.branch}
          <code>{r.commit.slice(0, 7)}</code>
        </span>
      }
      onClick={() => go("deployments", p, r.id)}
    >
      {!compact && <span className="dim optional">{r.target}</span>}
      <span className="dim age">{ago(r.at)}</span>
    </Line>
  );
}
function newDeployment(p: Project, target?: App, git = false) {
  if (busy(p)) return notify("Wait for the current operation to finish.");
  if (!p.repo || p.caps.Repository !== "Ready")
    return confirmAction(
      "Connect a repository",
      <p>Choose a GitHub repository for {p.name} first.</p>,
      () => enable(p, "Repository"),
      "Connect repository",
      false,
    );
  const apps = target
    ? [target]
    : p.apps.filter((a) => a.rights.includes("Deploy"));
  if (!apps.length) return newApp(p, (a) => newDeployment(p, a, git));
  const commits = [id(), id(), id()];
  show({
    title: git ? "GitHub push" : "New deployment",
    fields: [
      { label: "Application", options: apps.map((x) => x.name) },
      { label: "Commit", options: commits },
      { label: "Message", value: "Update " + p.name },
      {
        label: "Build executor",
        options:
          apps[0].type === targets[2]
            ? ["Cloudflare", "GitHub Actions", "Ubuntu"]
            : ["Ubuntu", "GitHub Actions", "Cloudflare"],
      },
      { label: "Build command", value: "npm run build" },
      { label: "Output directory", value: "dist" },
    ],
    body: (v) => (
      <Info
        rows={{
          Repository: p.repo + " · " + p.branch,
          Runtime: apps.find((a) => a.name === v.Application)?.type,
          Delivery:
            v["Build executor"] === "Cloudflare"
              ? "Provider build · Static assets"
              : "Hanoryx artifact",
          Access: "Keep existing routes · Private by default",
          Budget: "2 CPU · 2 GB · 10 min",
          Secrets: "No build secrets",
        }}
      />
    ),
    submit: git ? "Push commit" : "Deploy",
    run: (v) => {
      const a = apps.find((a) => a.name === v.Application)!;
      if (!v["Build command"].trim()) return "Enter a build command.";
      if (v["Build executor"] === "Cloudflare" && a.type !== targets[2])
        return "Cloudflare builds require a static site.";
      if (
        !/^[\w/-]+$/.test(v["Output directory"]) ||
        v["Output directory"].startsWith("/")
      )
        return "Use a relative output directory.";
      return deploy(p, {
        id: id(),
        at: Date.now(),
        title: v.Message,
        app: a.id,
        repo: p.repo,
        commit: v.Commit,
        branch: p.branch,
        target: a.type,
        build: v["Build executor"],
        trigger: git ? "GitHub" : "Manual",
        delivery: git ? id() : undefined,
        recipe: v["Build command"],
        path: v["Output directory"],
        status: "Building",
      });
    },
  });
}
export function Repository({ p }: { p: Project }) {
  return (
    <Panel title={p.repo}>
      <Line
        icon={<GitBranch />}
        title={p.branch}
        sub="Authorized GitHub branch"
      >
        <Button
          onClick={() =>
            show({
              title: "Change branch",
              fields: [
                {
                  label: "Branch",
                  value: p.branch,
                  pattern: "[a-zA-Z0-9_./\\-]+",
                },
              ],
              run: (v) => {
                p.branch = v.Branch;
                audit(p, "Branch updated");
              },
            })
          }
        >
          Change
        </Button>
      </Line>
      <Line
        title="Deploy on push"
        sub={p.auto ? "Only pushes to " + p.branch : "Manual deployment"}
      >
        <Button
          onClick={() => {
            p.auto = !p.auto;
            audit(p, "GitHub trigger " + (p.auto ? "enabled" : "disabled"));
          }}
        >
          {p.auto ? "Disable" : "Enable"}
        </Button>
      </Line>
      {p.auto && (
        <Line title="Push event">
          <Button onClick={() => newDeployment(p, undefined, true)}>
            Simulate push
          </Button>
        </Line>
      )}
      <Line title="Release history" onClick={() => go("deployments", p)} />
    </Panel>
  );
}
export function Deployments() {
  const { p, detail } = route(),
    [filter, set] = useState("All statuses");
  const r = p?.releases.find((x) => x.id === detail);
  if (detail && (!r || !p)) return <Empty title="Release unavailable" />;
  if (r && p) {
    const a = p.apps.find((x) => x.id === r.app),
      job = db.jobs.find((j) => j.release === r.id),
      live = p.releases.find((x) => x.app === r.app && x.status === "Ready"),
      host = p.routes.find((x) => x.app === r.app)?.host;
    return (
      <>
        <Head title={r.title} back={() => go("deployments", p)}>
          {a?.rights.includes("Deploy") && (
            <>
              <Button
                icon={History}
                disabled={
                  !live || live === r || r.status !== "Ready" || busy(p)
                }
                onClick={() =>
                  confirmAction(
                    "Roll back to " + r.commit + "?",
                    "Reactivate this artifact. Database changes remain in place.",
                    () =>
                      deploy(p, {
                        ...r,
                        trigger: "Rollback",
                        id: id(),
                        title: "Rollback to " + r.commit,
                        status: "Building",
                        at: Date.now(),
                      }),
                    "Roll back",
                  )
                }
              >
                Roll back
              </Button>
              <Button
                primary
                disabled={busy(p)}
                onClick={() => {
                  const err = deploy(p, {
                    ...r,
                    trigger: "Manual",
                    at: Date.now(),
                    status: "Building",
                    id: id(),
                  });
                  if (err) notify(err);
                }}
              >
                Redeploy
              </Button>
            </>
          )}
        </Head>
        <div className="split">
          <Panel title="Deployment" action={<Status value={r.status} />}>
            <Info
              rows={{
                Application: a?.name || "Removed",
                Repository: r.repo,
                Commit: r.branch + " / " + r.commit,
                Trigger: r.trigger + (r.delivery ? " · " + r.delivery : ""),
                Build: r.build + " · " + r.recipe,
                Artifact:
                  r.status === "Ready"
                    ? r.path + "@" + r.commit + " · " + r.build
                    : "Unavailable",
                Runtime: r.target,
                Delivery:
                  r.build === "Cloudflare"
                    ? "Provider build"
                    : "Hanoryx artifact",
                Data: p.caps.Database ? "Auckland, NZ" : "No database",
                URL: host ? "https://" + host : "Private",
                Revision: r.status === "Ready" ? "rev_" + r.id : "Unpublished",
                "Serving commit": live?.commit || "None",
                "Release health":
                  r.status === "Ready"
                    ? "Passed"
                    : r.status === "Failed"
                      ? "Failed"
                      : "Unavailable",
              }}
            />
          </Panel>
          <div className="stack">
            <Panel title="Build log">
              {job && (
                <Line
                  title={"op_" + job.id}
                  sub={new Date(r.at).toLocaleString()}
                  onClick={() => go("operations", p, job.id)}
                />
              )}
              <pre>
                {deploySteps
                  .slice(0, job?.step ?? 5)
                  .map((x, i) => "0" + (i + 1) + "  " + x + " · OK")
                  .join("\n")}
                {job?.error && "\n" + job.error}
              </pre>
            </Panel>
            {a && (
              <Panel>
                <Line
                  title={a.name}
                  sub={a.type}
                  onClick={() => go("applications", p, a.id)}
                />
              </Panel>
            )}
          </div>
        </div>
      </>
    );
  }
  return (
    <>
      <Head title="Deployments">
        {p && (
          <Button icon={GitBranch} onClick={() => go("repository", p)}>
            Repository
          </Button>
        )}
        <Button
          primary
          icon={Plus}
          onClick={() => chooseProject((x) => newDeployment(x))}
        >
          New deployment
        </Button>
      </Head>
      <Panel>
        <List
          rows={releases().filter(
            (x) => filter === "All statuses" || x.r.status === filter,
          )}
          filters={
            <Select
              label="Status"
              items={[
                "All statuses",
                "Ready",
                "Failed",
                "Building",
                "Canceled",
                "Unknown",
                "Partially applied",
              ]}
              value={filter}
              change={set}
            />
          }
          search={({ p, r }) => p.name + r.title + r.commit + r.repo}
          placeholder="Search deployments"
          empty="No deployments"
        >
          {({ p, r }) => <ReleaseLine r={r} p={p} key={r.id} />}
        </List>
      </Panel>
    </>
  );
}

function endpoint(p: Project, a?: App) {
  const apps = a ? [a] : p.apps.filter((x) => x.rights.includes("Deploy"));
  if (!apps.length)
    return show({
      title: "Application required",
      body: "Add an application or grant deploy rights first.",
    });
  show({
    title: "Add route",
    fields: [
      { label: "Application", options: apps.map((a) => a.name) },
      {
        label: "Hostname",
        placeholder: "app.example.com",
        pattern: "[a-z0-9][a-z0-9.\\-]+[.][a-z]{2,}",
      },
      {
        label: "Access",
        options: ["Tailscale Serve", "Tailscale Funnel", "Cloudflare public"],
      },
    ],
    body: (v) => (
      <p>
        {v.Access === "Tailscale Serve"
          ? "Only tailnet members can connect."
          : "Anyone on the internet can reach this address."}
      </p>
    ),
    submit: "Add route",
    run: (v) => {
      if (db.projects.some((x) => x.routes.some((r) => r.host === v.Hostname)))
        return "Hostname already in use.";
      const a = apps.find((a) => a.name === v.Application)!;
      function add() {
        p.routes.push({
          app: a.id,
          port: a.port,
          host: v.Hostname,
          access: v.Access,
        });
        audit(p, "Route added · " + v.Hostname);
        go("networking", p, v.Hostname);
      }
      if (v.Access === "Tailscale Serve") add();
      else
        confirmAction(
          "Publish to the internet?",
          v.Hostname + " → " + a.name + " via " + v.Access,
          add,
          "Publish",
        );
    },
  });
}
export function Networking() {
  const { p, detail, projects } = route(),
    r = p?.routes.find((r) => r.host === detail);
  if (p && r) {
    const a = p.apps.find((a) => a.id === r.app);
    return (
      <>
        <Head title={r.host} back={() => go("networking", p)}>
          <Button
            danger
            onClick={() =>
              confirmAction(
                "Remove route?",
                r.host,
                () => {
                  p.routes = p.routes.filter((x) => x !== r);
                  audit(p, "Route removed");
                  go("networking", p);
                },
                "Remove",
              )
            }
          >
            Remove route
          </Button>
        </Head>
        <Panel
          title="HTTPS"
          action={
            <Status value={a?.state === "Running" ? "Online" : "Offline"} />
          }
        >
          <Info
            rows={{
              Address: (
                <span>
                  https://{r.host} <Clipboard text={"https://" + r.host} />
                </span>
              ),
              Audience:
                r.access === "Tailscale Serve" ? "Private · tailnet" : "Public",
              Provider: r.access,
              Upstream: a?.name + " · :" + r.port,
              Policy:
                r.access === "Tailscale Serve"
                  ? "Tailnet identity"
                  : "Public HTTPS",
              TLS: "Managed",
              WebSockets: "Enabled",
            }}
          />
        </Panel>
      </>
    );
  }
  return (
    <>
      <Head title="Networking">
        <Button
          primary
          icon={Plus}
          onClick={() => chooseProject((p) => endpoint(p))}
        >
          Add route
        </Button>
      </Head>
      <Panel title="Endpoints">
        <List
          rows={projects.flatMap((p) => p.routes.map((r) => ({ p, r })))}
          search={({ p, r }) => p.name + r.host}
          placeholder="Search endpoints"
          empty="No routes"
        >
          {({ p, r }) => (
            <Line
              key={r.host}
              title={r.host}
              icon={<Globe />}
              sub={p.name + " · " + r.access}
              onClick={() => go("networking", p, r.host)}
            >
              <Status
                value={r.access === "Tailscale Serve" ? "Private" : "Public"}
              />
            </Line>
          )}
        </List>
      </Panel>
      <Panel title="Private access">
        {["Tailscale", "Cloudflare Tunnel", "OpenSSH", "SFTP"].map(
          (name, i) => (
            <Line
              key={name}
              title={name}
              sub={
                [
                  "hanoryx-server · Serve",
                  "hc-ingress · HTTPS",
                  "Restricted workspace · Port 22",
                  "Project files · Port 22",
                ][i]
              }
              onClick={() =>
                inspect(name, {
                  Host: "hanoryx-server",
                  Scope: p?.name || "Owner",
                  Access:
                    i > 1
                      ? "SSH key · workspace account"
                      : i
                        ? "Explicit routes only"
                        : "Tailnet",
                  ...(i > 1
                    ? {
                        Command:
                          (i === 2 ? "ssh " : "sftp ") +
                          "workspace@hanoryx-server",
                      }
                    : {}),
                })
              }
            >
              <Status value="Connected" />
            </Line>
          ),
        )}
      </Panel>
    </>
  );
}
export function Logs({ source }: { source?: string }) {
  const { projects, p } = route(),
    [level, set] = useState("All levels");
  const lines = db.jobs
    .filter((j) => !p || p.id === j.pid)
    .flatMap((j) =>
      [...j.steps.slice(0, j.step), ...(j.error ? [j.error] : [])]
        .reverse()
        .map((text, i) => ({
          text,
          source: j.action,
          level: i === 0 && j.error ? "Error" : "Info",
          j,
        })),
    )
    .filter(
      (x) =>
        (!source || x.source.includes(source)) &&
        (level === "All levels" || level === x.level),
    )
    .slice(0, 500);
  return (
    <>
      {!source && <Head title="Logs" />}
      <Panel title={source || "Event stream"}>
        <List
          rows={lines}
          placeholder="Filter by message, operation or project"
          filters={
            <Select
              value={level}
              label="Log level"
              items={["All levels", "Info", "Error"]}
              change={set}
            />
          }
          search={(x) => x.text + x.j.id + x.j.project + x.source}
          limit={30}
          empty="No events"
        >
          {(x, i) => (
            <button
              key={i}
              className="log"
              onClick={() =>
                go(
                  "operations",
                  projects.find((p) => p.id === x.j.pid),
                  x.j.id,
                )
              }
            >
              <time>{new Date(x.j.at).toLocaleTimeString()}</time>
              <b className={x.level === "Error" ? "red" : ""}>{x.level}</b>
              <span>{x.source}</span>
              <span>{x.text}</span>
              <code>{x.j.id}</code>
            </button>
          )}
        </List>
      </Panel>
    </>
  );
}
