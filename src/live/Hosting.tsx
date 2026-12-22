import { useEffect, useRef, useState } from "react";
import {
  Activity,
  Box,
  Clock,
  Database,
  Globe,
  HardDrive,
  Mail,
  Plus,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { Button } from "../components/Button";
import { Head } from "../components/Head";
import { Panel, Line } from "../components/Panel";
import { Status } from "../components/Status";

import { projectSettings } from "../features/projects/projectSettings";
import type { Project } from "../domain/types";
import { go, route } from "../state/navigation";
import { render } from "../state/workspace";
import { expireSession } from "../state/ownerSession";
import { Charts, Events } from "./Traffic";
import { Backend } from "./Backend";
import { RuntimeLogs } from "./RuntimeLogs";
import { Onboarding } from "./Onboarding";
import { call, names, services, type App, type Service } from "./workload";
import type { Site } from "./Website";

const sections: Record<string, string> = {
  overview: "Overview",
  deployments: "Deployments",
  metrics: "Metrics",
  logs: "Observability",
  networking: "Domains & routes",
  security: "Security",
  bindings: "Services",
  repository: "Source",
  settings: "Settings",
};
const format = (bytes: number) =>
  bytes < 1024
    ? bytes + " B"
    : bytes < 1048576
      ? (bytes / 1024).toFixed(1) + " KiB"
      : (bytes / 1048576).toFixed(1) + " MiB";
const titleCase = (s: string) => s[0].toUpperCase() + s.slice(1);
type Runtime = NonNullable<Project["runtime"]>;
type Snapshot = { app: App; runtime: Runtime; site: Site; time: Date };
type Reading = { rows?: Record<string, unknown>[]; error?: string };
const recent = new WeakMap<Project, Snapshot>();
const readings = new WeakMap<
  Project,
  Partial<Record<"usage" | "activity", Reading>>
>();
export function Hosting({ p }: { p: Project }) {
  const { page, detail } = route();
  const onboarding =
    page === "applications" &&
    ["new", "edit", "github", "site"].includes(detail);
  const [snapshot, setSnapshot] = useState<Snapshot | undefined>(() =>
    onboarding ? undefined : recent.get(p),
  );
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const active = useRef(false),
    locked = useRef(false);
  const candidate = useRef<string | undefined>(undefined);
  const [activity, setActivity] = useState<Reading>(
    () => readings.get(p)?.activity ?? {},
  );
  const [usage, setUsage] = useState<Reading>(
    () => readings.get(p)?.usage ?? {},
  );
  const sequence = useRef(0);
  async function read(
    action: "activity" | "usage",
    save: typeof setUsage,
    version: number,
  ) {
    try {
      const rows = await call<Record<string, unknown>[]>(p, action);
      if (active.current && version === sequence.current) {
        readings.set(p, { ...readings.get(p), [action]: { rows } });
        save({ rows });
      }
    } catch (e) {
      if (active.current && version === sequence.current && !expireSession(e))
        save((last) => ({
          ...last,
          error: "Could not refresh " + action + ".",
        }));
    }
  }
  async function refresh(action = "hosting", command?: string) {
    if (locked.current) return;
    locked.current = true;
    setBusy(command || action);
    try {
      const version = ++sequence.current;
      if (!onboarding) {
        void read("activity", setActivity, version);
        if (!p.bridge) void read("usage", setUsage, version);
      }
      const [status, workload, web] = await Promise.allSettled([
        call<Runtime>(p, "status"),
        call<App>(p, action, command ? { command } : {}),
        call<Site>(p, "web"),
      ]);
      if (status.status === "rejected") throw status.reason;
      const runtime = status.value;
      if (runtime.offline)
        throw Error("The runtime is unavailable for this project.");
      if (workload.status === "rejected") throw workload.reason;
      if (web.status === "rejected") throw web.reason;
      const app = workload.value,
        site = web.value;
      if (!active.current) return;
      if (app.candidate) candidate.current = app.candidate;
      const next = {
        runtime,
        app: { ...app, candidate: candidate.current },
        site,
        time: new Date(),
      };
      if (!onboarding) recent.set(p, next);
      setSnapshot(next);
      p.runtime = runtime;
      p.workloadReady = app.name
        ? ["active", "running"].includes(app.state) &&
          app.imap !== false &&
          app.smtp !== false &&
          app.health !== "unhealthy" &&
          !app.endpoints?.some((x) => !x.listening)
        : undefined;
      p.workload = app.imap !== undefined ? "bridge" : app.config?.kind || "";
      render();
      setError("");
    } catch (e) {
      if (active.current && !expireSession(e))
        setError(e instanceof Error ? e.message : "Hosting unavailable");
    } finally {
      locked.current = false;
      setBusy("");
    }
  }
  useEffect(() => {
    active.current = true;
    if (onboarding) {
      recent.delete(p);
      readings.delete(p);
    }
    void refresh();
    const poll = () => {
      if (!onboarding && !document.hidden) void refresh();
    };
    const timer = setInterval(poll, 30000);
    document.addEventListener("visibilitychange", poll);
    return () => {
      active.current = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
    };
  }, []);
  const current = page === "applications" ? "overview" : page;
  const retry = (
    <Button disabled={!!busy} icon={RefreshCw} onClick={() => void refresh()}>
      Refresh
    </Button>
  );
  if (!snapshot)
    return (
      <>
        <Head title={current === "overview" ? p.name : sections[current]} />
        {error ? (
          <Panel className="pad stack">
            <div role="alert">
              <p>
                {current === "deployments" &&
                error === "The runtime is unavailable for this project."
                  ? "Install the runtime first."
                  : error}
              </p>
            </div>

            <div className="actions">
              {retry}
              <Button onClick={() => go("applications", p, "workloads")}>
                Workloads
              </Button>
            </div>
          </Panel>
        ) : (
          <p role="status">Checking services…</p>
        )}
      </>
    );
  const { app, runtime, site, time } = snapshot;
  const bridge = p.bridge || app.imap !== undefined,
    kind = bridge ? "bridge" : app.config?.kind;
  const hasSite = !!(
    site.active ||
    site.previous ||
    site.secrets.SITE_PASSWORD
  );
  const enabled = Object.keys(runtime.services) as Service[];
  const hasServices = enabled.length > 0;
  if (onboarding && !bridge)
    return (
      <Onboarding p={p} app={app} runtime={runtime} site={site} mode={detail} />
    );
  const running = ["active", "running"].includes(app.state);
  const start = (mode = "new") => go("applications", p, mode);
  const edit = app.config?.domain ? (
    <a
      className="btn"
      href={"https://" + app.config.domain}
      target="_blank"
      rel="noreferrer"
    >
      Visit
    </a>
  ) : (
    <Button onClick={() => start("edit")}>Edit deployment</Button>
  );
  const add = (
    <Button primary icon={Plus} onClick={() => start()}>
      New application
    </Button>
  );
  const nav = Object.keys(sections).filter((k) => {
    if (k === "bindings") return !bridge || hasServices;
    if (k === "repository") return !bridge;
    if (k === "networking") return kind !== "worker" || hasSite;
    return true;
  });
  const navigate = (key: string) =>
    go(
      key === "security" || key === "bindings" ? "applications" : key,
      p,
      key === "security" || key === "bindings" ? key : "",
    );
  const requested = page === "applications" && detail ? detail : current;
  const tab = nav.includes(requested) ? requested : "overview";
  const endpoints = (
    <>
      {app.config?.domain && (
        <Line title={app.config.domain} sub="Cloudflare Tunnel">
          <a
            href={"https://" + app.config.domain}
            target="_blank"
            rel="noreferrer"
            className="btn"
          >
            Visit
          </a>
        </Line>
      )}
      {app.config?.domain === "wiki.hanoryx.com" && (
        <Line
          title="mcp.hanoryx.com/mcp"
          sub="Codex · Read-only bearer token · Cloudflare Worker"
        />
      )}
      {bridge && (
        <>
          <Line title="IMAP" sub="127.0.0.1 · 1143 · STARTTLS">
            <Status value={app.imap ? "Ready" : "Unavailable"} />
          </Line>
          <Line title="SMTP" sub="127.0.0.1 · 1025 · STARTTLS">
            <Status value={app.smtp ? "Ready" : "Unavailable"} />
          </Line>
        </>
      )}
      {app.datagrams?.map((e) => (
        <Line
          key={"udp" + e.internal}
          title={"UDP " + e.internal + " · 127.0.0.1:" + (e.host || "—")}
          sub="Reachability unverified"
        />
      ))}
      {app.endpoints?.map(({ host, internal, listening }, i) => (
        <Line
          key={internal}
          title={
            host
              ? (kind === "web" && i === 0 ? "http://" : "") +
                "127.0.0.1:" +
                host +
                (app.setup ? "/admin" : "")
              : "Port unavailable"
          }
          sub={
            app.config?.domain
              ? internal === 8081
                ? "Read-only MCP"
                : "Browser origin"
              : "TCP " +
                internal +
                (host ? " · scripts/hx forward " + host : "")
          }
        >
          <Status value={listening ? "Listening" : "Unavailable"} />
        </Line>
      ))}
      {app.name &&
        !bridge &&
        !app.endpoints?.length &&
        !app.datagrams?.length && (
          <Line
            title="No inbound ports"
            sub="This container has no published URL."
          />
        )}
      {site.active && (
        <Line title="Private site" sub={site.url}>
          <a className="btn" href={site.url} rel="noreferrer" target="_blank">
            Open
          </a>
        </Line>
      )}
    </>
  );
  const state = app.name ? <Status value={titleCase(app.state)} /> : null;
  const controls = (
    <div className="actions pad">
      {(running ? ["restart", "stop"] : ["start"]).map((command) => (
        <Button
          key={command}
          disabled={!!busy}
          onClick={() => {
            if (
              command === "start" ||
              confirm(
                titleCase(command) +
                  " " +
                  app.name +
                  "? Active connections will close.",
              )
            )
              void refresh("control_app", command);
          }}
        >
          {titleCase(command)}
        </Button>
      ))}
    </div>
  );
  const release = (
    <Panel
      title={
        bridge
          ? "Installed package"
          : app.config?.domain
            ? "GitHub Actions · main"
            : "Container image"
      }
      action={
        !app.config?.domain && (
          <Button
            disabled={!!busy}
            onClick={() => void refresh("check_update")}
          >
            Check version
          </Button>
        )
      }
    >
      <Line
        title={
          app.config?.domain
            ? app.config.repository +
              " · " +
              app.name?.split(":").pop()?.slice(0, 10)
            : app.name
        }
        sub={app.version}
      >
        {state}
      </Line>
      {app.deployed && (
        <Line
          title={bridge ? "Estimated installation" : "Deployed"}
          sub={new Date(app.deployed).toLocaleString()}
        />
      )}
      {app.candidate && (
        <Line
          title={
            app.version === app.candidate
              ? "Version matches"
              : "Different version available"
          }
          sub={app.candidate}
        />
      )}
    </Panel>
  );
  const sitePanel = hasSite && (
    <Backend project={p} view="SiteControls" initialSite={site} />
  );
  const source = app.config?.repository;
  const builds = app.builds && (
    <Panel title="Build and deployment history">
      {app.builds.map((entry, i) => (
        <Line
          key={i}
          title={
            entry.state + (entry.sha ? " · " + entry.sha.slice(0, 10) : "")
          }
          sub={new Date(entry.at * 1000).toLocaleString()}
        >
          {entry.run && (
            <a
              className="btn"
              href={
                "https://github.com/" + source + "/actions/runs/" + entry.run
              }
              target="_blank"
              rel="noreferrer"
            >
              Build log
            </a>
          )}
        </Line>
      ))}
    </Panel>
  );
  const failures = [
    app.builds?.[0] && /failed|unavailable/.test(app.builds[0].state)
      ? app.builds[0].state
      : "",
    app.traffic?.minutes.some((m) => m.failed > 0)
      ? "Server errors recorded in the last hour"
      : "",
    app.state && !running ? "Workload is " + app.state : "",
    bridge && (!app.imap || !app.smtp) ? "A Bridge greeting failed" : "",
    app.health === "unhealthy" ? "Image health check failed" : "",
    app.endpoints?.some((x) => !x.listening)
      ? "A private TCP port is unavailable"
      : "",
    ...enabled
      .filter((k) => runtime.services[k] !== "ready")
      .map((k) => services[k] + " · " + runtime.services[k]),
  ].filter(Boolean);
  return (
    <>
      <Head
        title={
          tab === "overview"
            ? p.name
            : bridge && tab === "networking"
              ? "Connections"
              : sections[tab]
        }
      >
        <Button onClick={() => go("applications", p, "workloads")}>
          Workloads
        </Button>
        {retry}
        {!bridge && (!app.name ? add : edit)}
      </Head>
      <nav className="hostTabs" aria-label="Project sections">
        {nav.map((k) => (
          <button
            key={k}
            aria-current={tab === k ? "page" : undefined}
            onClick={() => navigate(k)}
          >
            {bridge && k === "networking" ? "Connections" : sections[k]}
          </button>
        ))}
      </nav>
      {error && <p role="alert">{error}</p>}
      {busy && busy !== "hosting" && <p role="status">Working…</p>}
      <div className="hosting stack">
        {tab === "overview" && (
          <>
            <div className="hostSummary">
              <span>
                {kind
                  ? names[kind]
                  : site.active
                    ? "Private site"
                    : hasServices
                      ? "Managed backend"
                      : "Empty project"}
              </span>
              {state}
              {app.setup && <Status value="Setup required" />}
              <small>Checked {time.toLocaleTimeString()}</small>
            </div>
            {app.traffic && <Charts data={app.traffic} compact />}
            {!app.name && !hasServices && !hasSite ? (
              <Panel title="Get started">
                <Line
                  icon={<Box />}
                  title="Choose a workload"
                  sub="Start from a template, container, worker or private site"
                  onClick={() => start()}
                />
                <Line
                  icon={<Globe />}
                  title="Inspect a GitHub repository"
                  sub="Detect requirements from a public repository"
                  onClick={() => start("github")}
                />
              </Panel>
            ) : (
              <div className="split">
                <div className="stack">
                  {app.name && (
                    <Panel title={bridge ? "Proton Mail Bridge" : "Runtime"}>
                      <Line
                        icon={bridge ? <Mail /> : <Box />}
                        title={bridge ? "Package " + app.version : app.name}
                        sub={
                          bridge
                            ? "Managed systemd service"
                            : app.config?.memory +
                              " MiB · " +
                              (app.config?.cpu ?? 1) +
                              " CPU · Podman"
                        }
                      />
                      <Line
                        icon={<Clock />}
                        title={running ? "Started" : "Last start"}
                        sub={
                          app.started
                            ? bridge
                              ? app.started
                              : new Date(app.started).toLocaleString()
                            : "Unavailable"
                        }
                      >
                        {app.restarts} restarts
                      </Line>
                      <Line
                        icon={<HardDrive />}
                        title={bridge ? "Bridge directory" : "Persistent data"}
                        sub={
                          bridge
                            ? app.files + " files"
                            : app.mounts?.map((m) => m.path).join(" · ")
                        }
                      >
                        {format(app.bytes)}
                      </Line>
                      {controls}
                    </Panel>
                  )}
                  {hasServices && (
                    <Panel title="Connected services">
                      {enabled.map((k) => (
                        <Line
                          key={k}
                          icon={<Database />}
                          title={services[k]}
                          onClick={() => go(k, p)}
                        >
                          <Status value={titleCase(runtime.services[k])} />
                        </Line>
                      ))}
                    </Panel>
                  )}
                  {!app.name && !hasServices && (
                    <Panel title="Static hosting">
                      <Line
                        title={
                          site.active
                            ? "Active release"
                            : "Private site offline"
                        }
                        sub={site.active}
                        onClick={() => navigate("deployments")}
                      />
                    </Panel>
                  )}
                </div>
                <div className="stack">
                  {(app.name || site.active) && (
                    <Panel title={bridge ? "Connections" : "Access"}>
                      {endpoints}
                      {bridge && (
                        <p className="pad">
                          Use Bridge credentials with STARTTLS over the private
                          tunnel.
                        </p>
                      )}
                      {app.setup && (
                        <Line
                          title="Setup required"
                          sub="Open the private Stalwart wizard to configure mail."
                          onClick={() => navigate("networking")}
                        />
                      )}
                    </Panel>
                  )}
                  <Panel title="Monitoring">
                    <Line
                      icon={<Activity />}
                      title={
                        failures.length
                          ? failures.length + " issues"
                          : "No issues detected"
                      }
                      sub={failures[0] || "View checks and operations"}
                      onClick={() => navigate("logs")}
                    />
                    <Line
                      icon={<ShieldCheck />}
                      title="Security"
                      sub="Private access and credentials"
                      onClick={() => navigate("security")}
                    />
                  </Panel>
                </div>
              </div>
            )}
          </>
        )}
        {tab === "deployments" && (
          <>
            {app.name && release}
            {!bridge && (hasSite || !app.name) && (
              <>
                <Panel
                  title="Private site"
                  action={
                    <div className="actions">
                      <Button
                        onClick={() =>
                          go("applications", p, "workloads", p.id, "uploads")
                        }
                      >
                        Upload folder
                      </Button>
                      <Button onClick={() => start("site")}>
                        {hasSite ? "New release" : "Deploy site"}
                      </Button>
                    </div>
                  }
                >
                  <Line
                    title={site.active ? "Active release" : "No active release"}
                    sub={site.active || undefined}
                  />
                </Panel>
                {sitePanel}
              </>
            )}
            {builds ?? (
              <Backend project={p} view="Releases" readings={activity} />
            )}
          </>
        )}
        {tab === "networking" && (
          <>
            <Panel title={bridge ? "Mail connections" : "Domains & routes"}>
              {endpoints}
              {!app.name && !site.active && (
                <Line title="No active endpoints" />
              )}
              <p className="pad">
                {bridge
                  ? "Forward IMAP and SMTP with scripts/hx connect --mail. Verify the Bridge certificate."
                  : app.config?.domain
                    ? "Cloudflare forwards traffic to private loopback listeners."
                    : "Endpoints are private. Public domains and DNS are not managed here."}
              </p>
            </Panel>
            {app.setup && (
              <Panel title="Stalwart setup">
                <Line
                  title="1. Forward the admin port"
                  sub={"scripts/hx forward " + (app.port || "PORT")}
                />
                <Line
                  title="2. Retrieve the temporary admin login on your Mac"
                  sub={"scripts/hx stalwart-login " + p.id}
                />
                <Line
                  title="3. Open the wizard"
                  sub={
                    "http://127.0.0.1:" +
                    app.port +
                    "/admin · Save the permanent credentials before restarting."
                  }
                />
                <Line
                  title="4. Plan mail delivery"
                  sub="Public SMTP, submission, IMAP, TLS and DNS are not configured. No mail ports are published."
                />
              </Panel>
            )}
          </>
        )}
        {tab === "metrics" && (
          <>
            {app.traffic && <Charts data={app.traffic} />}
            {app.name && (
              <Panel title="Workload usage">
                {bridge && Number.isFinite(Number(app.memory)) && (
                  <Line title="Memory">{format(Number(app.memory))}</Line>
                )}
                <Line title="Restarts">{app.restarts}</Line>
                {app.mounts?.map((m) => (
                  <Line key={m.path} title={m.path}>
                    {format(m.bytes)}
                  </Line>
                ))}
                {bridge && (
                  <Line title="Bridge directory" sub={app.files + " files"}>
                    {format(app.bytes)}
                  </Line>
                )}
                {app.writable != null && (
                  <Line title="Writable layer">{format(app.writable)}</Line>
                )}
              </Panel>
            )}
            {!bridge && <Backend project={p} view="Usage" readings={usage} />}
          </>
        )}
        {tab === "logs" && (
          <>
            <Panel
              title="Issues & checks"
              action={<small>{time.toLocaleTimeString()}</small>}
            >
              {failures.length ? (
                failures.map((issue) => (
                  <Line key={issue} title={issue}>
                    <Status value="Needs attention" />
                  </Line>
                ))
              ) : (
                <Line
                  title="No issues detected"
                  sub="Service state and private listeners"
                />
              )}
              {app.health && (
                <Line title="Image health check">{app.health}</Line>
              )}
              {endpoints}
            </Panel>
            {app.name && !bridge && <RuntimeLogs p={p} />}
            {app.traffic && <Events data={app.traffic} />}
            {builds}
            <h2>Management events</h2>
            <Backend project={p} view="Activity" readings={activity} />
          </>
        )}
        {tab === "security" && (
          <Panel title="Access & isolation">
            <Line
              title="Network exposure"
              sub={
                bridge
                  ? "Loopback IMAP and SMTP · STARTTLS"
                  : app.config?.domain
                    ? "Cloudflare Tunnel · loopback origin"
                    : "Loopback only · SSH forwarding required"
              }
            />
            {app.name && (
              <Line
                title={
                  bridge
                    ? "Bridge-generated credentials"
                    : "Container isolation"
                }
                sub={
                  bridge
                    ? "Use the local Bridge password in your mail client."
                    : "Rootless Podman · no new privileges · NET_BIND_SERVICE only"
                }
              />
            )}
            {app.config?.secrets.map((key) => (
              <Line
                key={key}
                title={key}
                sub="Environment secret · redeploy after rotation"
              />
            ))}
            {hasSite && (
              <Line
                title="Private preview"
                sub={
                  site.secrets.SITE_PASSWORD
                    ? "HTTP Basic · preview"
                    : "Password required"
                }
              />
            )}
            {(!bridge || hasSite) && (
              <Line title="Manage secrets" onClick={() => go("secrets", p)} />
            )}
            {runtime.services.auth && (
              <Line
                title="Application accounts"
                onClick={() => go("auth", p)}
              />
            )}
          </Panel>
        )}
        {tab === "bindings" && (
          <Backend project={p} view="Services" initialRuntime={runtime} />
        )}
        {tab === "repository" && (
          <Panel title="Source">
            {source && (
              <Line
                title={source}
                sub={
                  app.config?.domain
                    ? "Automatic builds from main"
                    : "Inspected GitHub repository"
                }
              >
                <a
                  className="btn"
                  href={"https://github.com/" + source}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open
                </a>
              </Line>
            )}
            {app.name && <Line title="Deployed image" sub={app.name} />}
            {site.active && (
              <Line
                title="Site files"
                sub={site.files?.length + " assets"}
                onClick={() => go("files", p)}
              />
            )}
            <Line
              title="Import from GitHub"
              sub="Inspect a public repository and review a new deployment"
              onClick={() => start("github")}
            />
          </Panel>
        )}
        {tab === "settings" && (
          <>
            {projectSettings(p)}
            <Panel title="Configuration">
              {app.name && (
                <Line
                  title={
                    bridge
                      ? "Service controls"
                      : app.config?.domain
                        ? "Continuous deployment"
                        : "Edit workload"
                  }
                  sub={
                    bridge
                      ? "Manage the existing user service"
                      : app.config?.domain
                        ? "GitHub Actions · main · automatic deployment"
                        : "Image, ports, storage and memory"
                  }
                  onClick={() =>
                    bridge
                      ? navigate("overview")
                      : app.config?.domain
                        ? navigate("deployments")
                        : start("edit")
                  }
                />
              )}
              {!bridge && (
                <Line
                  title="New application"
                  sub="Create a separate workload with independent configuration."
                  onClick={() => go("applications", p, "workloads", "create")}
                />
              )}
            </Panel>
          </>
        )}
      </div>
    </>
  );
}
