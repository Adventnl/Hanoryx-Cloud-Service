import { useEffect, useState } from "react";
import { Head } from "../components/Head";
import { Button } from "../components/Button";
import { Panel, Line } from "../components/Panel";
import type { Project } from "../domain/types";
import { go, route } from "../state/navigation";
import { expireSession } from "../state/ownerSession";
import { call, scoped, type App, type Plan } from "./workload";
import { Manifest } from "./Manifest";
import { RuntimeLogs } from "./RuntimeLogs";
import { Onboarding } from "./Onboarding";
import { UploadCenter } from "./UploadCenter";
import type { Site } from "./Website";

type Environment = { id: string; name: string };
type Workload = Environment & {
  kind: "container" | "site";
  environment: string;
};
type Catalog = { environments: Environment[]; workloads: Workload[] };

export function Workloads({ p }: { p: Project }) {
  const { tab, section } = route();
  const [events, setEvents] = useState<
    { operation: string; action: string; status: string; updated_utc: string }[]
  >([]);
  const navigate = (view: string) =>
    go("applications", p, "workloads", tab, view);
  const target = tab === "primary" ? p.id : tab;
  const [catalog, setCatalog] = useState<Catalog>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("");
  const [site, setSite] = useState<Site>();
  const [app, setApp] = useState<App>();
  const [usage, setUsage] = useState<Record<string, string>[]>([]);
  const [history, setHistory] = useState<Plan[]>([]);
  const [destination, setDestination] = useState("");
  const [rollback, setRollback] = useState<Plan>();
  const editing = section === "configure";
  const open = (id = "") => go("applications", p, "workloads", id);
  const selected = (c?: Catalog): Workload | undefined =>
    tab === "primary" && !p.bridge
      ? {
          id: p.id,
          name: "Project container",
          kind: "container",
          environment: p.id,
        }
      : tab === p.id
        ? { id: p.id, name: "Project site", kind: "site", environment: p.id }
        : c?.workloads.find((w) => w.id === tab);
  const resource = selected(catalog);
  const views =
    resource?.kind === "site"
      ? ["overview", "uploads", "secrets", "operations"]
      : ["overview", "releases", "manifest", "secrets", "logs", "operations"];
  const view = views.includes(section) ? section : "overview";
  const targets =
    catalog?.workloads.filter(
      (w) => w.id !== target && w.kind === "container",
    ) || [];
  const label = (w: Workload) =>
    catalog?.environments.find((e) => e.id === w.environment)?.name +
    " / " +
    w.name;
  const act = <T,>(action: string, params = {}) =>
    scoped<T>(p, target, action, params);
  async function refresh() {
    const data = await call<Catalog>(p, "resources");
    setCatalog(data);
    const w = selected(data);
    if (!w) return;
    setSite(await act<Site>("web"));
    if (view === "operations") {
      const rows = await call<typeof events>(p, "activity");
      setEvents(
        rows.filter((r) =>
          target === p.id
            ? !r.action.includes(" · ")
            : r.action.endsWith(" · " + target),
        ),
      );
    }
    if (
      w.kind === "container" &&
      !["operations", "secrets"].includes(section)
    ) {
      setHistory(await act<Plan[]>("releases"));
      const current = await act<App>("hosting");
      setApp(current);
      if (current.name && view === "overview" && !editing)
        setUsage(await act<Record<string, string>[]>("usage"));
    }
  }
  async function perform(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (e) {
      if (!expireSession(e))
        setError(e instanceof Error ? e.message : "Resource unavailable.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void perform(refresh);
  }, [section]);
  const change = (action: string, params = {}) =>
    perform(async () => {
      await act(action, params);
      setRollback(undefined);
      await refresh();
    });
  if (editing && resource && app && site)
    return (
      <Onboarding
        p={p}
        app={app}
        site={site}
        workload={target}
        mode={app.name ? "edit" : "new"}
        runtime={{ services: {} }}
        onExit={() => navigate("")}
      />
    );
  return (
    <>
      <Head
        title={resource?.name || "Workloads"}
        back={() => (tab ? open() : go("overview", p))}
      >
        <Button disabled={busy} onClick={() => perform(refresh)}>
          Refresh
        </Button>
        {!tab && catalog && (
          <>
            <Button onClick={() => open("environment")}>
              Create environment
            </Button>
            <Button primary onClick={() => open("create")}>
              Create workload
            </Button>
          </>
        )}
      </Head>
      <div className="hosting stack">
        {error && <p role="alert">{error}</p>}
        {busy && <p role="status">Checking workload state…</p>}
        {catalog && !tab && (
          <>
            <Panel
              title="Environments"
              action={
                <input
                  aria-label="Find workload"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="Find workload"
                />
              }
            >
              {catalog.environments.map((env) => {
                const matches = catalog.workloads.filter(
                  (w) =>
                    w.environment === env.id &&
                    w.name.toLowerCase().includes(filter.toLowerCase()),
                );
                return (
                  <div key={env.id}>
                    <Line
                      title={env.name}
                      sub={matches.length + " named workloads"}
                    />
                    {env.id === p.id && !filter && (
                      <>
                        <Line
                          title="Project resources"
                          sub="Original container, external service and backend controls"
                          onClick={() => go("overview", p)}
                        />
                        {!p.bridge && (
                          <Line
                            title="Project container"
                            sub="Review releases and manage runtime settings"
                            onClick={() => open("primary")}
                          />
                        )}
                        <Line
                          title="Project site"
                          sub="Upload files or manage the existing private site"
                          onClick={() => open(p.id)}
                        />
                      </>
                    )}
                    {matches.map((w) => (
                      <Line
                        key={w.id}
                        title={w.name}
                        sub={
                          w.kind === "site"
                            ? "Private static site"
                            : "OCI container"
                        }
                        onClick={() => open(w.id)}
                      />
                    ))}
                  </div>
                );
              })}
            </Panel>
            <p>
              Each named workload has its own releases and secrets. Environments
              group workloads on this installation. The installation owner can
              manage every environment.
            </p>
          </>
        )}
        {catalog && (tab === "environment" || tab === "create") && (
          <Panel
            title={
              tab === "environment" ? "Create environment" : "Create workload"
            }
          >
            <form
              className="setupBody"
              onSubmit={(e) => {
                e.preventDefault();
                const fields = Object.fromEntries(
                  new FormData(e.currentTarget),
                );
                void perform(async () => {
                  const next = await call<Catalog>(
                    p,
                    tab === "environment"
                      ? "create_environment"
                      : "create_workload",
                    fields,
                  );
                  open(
                    tab === "environment"
                      ? ""
                      : next.workloads[next.workloads.length - 1].id,
                  );
                });
              }}
            >
              <label>
                Name
                <input name="name" required maxLength={64} />
              </label>
              {tab === "create" && (
                <>
                  <label>
                    Environment
                    <select name="environment">
                      {catalog.environments.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Resource type
                    <select name="kind">
                      <option value="container">OCI container</option>
                      <option value="site">Private static site</option>
                    </select>
                  </label>
                </>
              )}
              <Button type="submit" primary disabled={busy}>
                Create
              </Button>
            </form>
          </Panel>
        )}
        {catalog &&
          tab &&
          !resource &&
          !["environment", "create"].includes(tab) && (
            <p role="alert">Workload unavailable in this project.</p>
          )}
        {resource && site && (
          <>
            <p>
              {
                catalog?.environments.find((e) => e.id === resource.environment)
                  ?.name
              }{" "}
              / {resource.name}
            </p>
            <nav className="hostTabs" aria-label="Workload navigation">
              {views.map((v) => (
                <button
                  key={v}
                  aria-current={view === v ? "page" : undefined}
                  onClick={() => navigate(v)}
                >
                  {v[0].toUpperCase() + v.slice(1)}
                </button>
              ))}
            </nav>
            {view === "operations" && (
              <Panel
                title={
                  target === p.id
                    ? "Recent project operations"
                    : "Workload operations"
                }
              >
                {!events.length && (
                  <p className="pad">
                    No matches in the last 50 project operations.
                  </p>
                )}
                {events.map((row) => (
                  <Line
                    key={row.operation}
                    title={row.action.split(" · ")[0]}
                    sub={row.updated_utc + " UTC"}
                    onClick={() => go("operations", p, row.operation)}
                  >
                    {row.status}
                  </Line>
                ))}
              </Panel>
            )}
            {resource.kind === "site" && view === "overview" && (
              <Panel
                title="Private site"
                action={
                  <Button
                    primary
                    onClick={() =>
                      navigate(
                        site.secrets.SITE_PASSWORD ? "uploads" : "secrets",
                      )
                    }
                  >
                    {site.secrets.SITE_PASSWORD
                      ? "Upload files"
                      : "Set password"}
                  </Button>
                }
              >
                <Line
                  title={site.active ? "Published" : "Unpublished"}
                  sub={site.url + " · username preview"}
                >
                  {site.active && (
                    <a
                      className="btn"
                      href={site.url}
                      rel="noreferrer"
                      target="_blank"
                    >
                      Visit
                    </a>
                  )}
                </Line>
                {site.active && (
                  <Line title="Active release" sub={site.active}>
                    <Button disabled={busy} onClick={() => change("unpublish")}>
                      Unpublish
                    </Button>
                  </Line>
                )}
                {site.previous && (
                  <Line title="Previous release" sub={site.previous}>
                    <Button disabled={busy} onClick={() => change("rollback")}>
                      Roll back
                    </Button>
                  </Line>
                )}
              </Panel>
            )}
            {view === "uploads" && (
              <UploadCenter p={p} target={tab} site={site} refresh={refresh} />
            )}
            {resource.kind === "container" && app && (
              <>
                {view === "overview" && (
                  <Panel
                    title={app.name || "No container deployed"}
                    action={
                      <Button
                        primary
                        disabled={busy || !!app.config?.domain}
                        onClick={() => navigate("configure")}
                      >
                        {app.name ? "Edit deployment" : "Configure container"}
                      </Button>
                    }
                  >
                    {app.name && (
                      <>
                        <Line title={app.state} sub={app.version}>
                          {(app.state === "running"
                            ? ["restart", "stop"]
                            : ["start"]
                          ).map((command) => (
                            <Button
                              key={command}
                              disabled={busy}
                              onClick={() => change("control_app", { command })}
                            >
                              {command}
                            </Button>
                          ))}
                        </Line>
                        {app.endpoints?.map((e) => (
                          <Line
                            key={e.internal}
                            title={
                              "TCP " +
                              e.internal +
                              " → 127.0.0.1:" +
                              (e.host || "—")
                            }
                            sub={
                              e.listening
                                ? "Accepting connections"
                                : "Unavailable"
                            }
                          />
                        ))}
                        {app.datagrams?.map((e) => (
                          <Line
                            key={e.internal}
                            title={
                              "UDP " +
                              e.internal +
                              " → 127.0.0.1:" +
                              (e.host || "—")
                            }
                            sub="Reachability unverified"
                          />
                        ))}
                        {app.mounts?.map((m) => (
                          <Line
                            key={m.path}
                            title={m.path}
                            sub={
                              m.bytes.toLocaleString() +
                              " bytes · retained volume"
                            }
                          />
                        ))}
                        {usage
                          .filter((r) => r.service === "Application")
                          .map((r) => (
                            <Line
                              key={r.service}
                              title="Current usage"
                              sub={
                                (r.cpu || "No CPU sample") +
                                " · " +
                                r.memory +
                                " · " +
                                r.tasks +
                                " tasks"
                              }
                            />
                          ))}
                      </>
                    )}
                  </Panel>
                )}
                {view === "manifest" && (
                  <Manifest
                    app={app}
                    p={p}
                    target={target}
                    exit={() => navigate("")}
                  />
                )}
                {view === "logs" &&
                  (app.name ? (
                    <RuntimeLogs p={p} target={target} />
                  ) : (
                    <p>Deploy a container to view log events.</p>
                  ))}
                {view === "releases" && !history.length && (
                  <p>No reviewed releases recorded.</p>
                )}
                {history.length > 0 && history[0].artifact !== app.version && (
                  <p role="alert">
                    The observed image differs from the latest recorded release.
                    Review a rollback to restore a recorded image.
                  </p>
                )}
                {view === "releases" && history.length > 0 && (
                  <Panel title="Releases">
                    {target !== p.id && targets.length > 0 && (
                      <label className="setupBody">
                        Deploy to
                        <select
                          value={destination}
                          disabled={busy}
                          onChange={(e) => {
                            setRollback(undefined);
                            setDestination(e.target.value);
                          }}
                        >
                          <option value="">This workload · rollback</option>
                          {targets.map((w) => (
                            <option key={w.id} value={w.id}>
                              {label(w)}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    {history.map((plan) => (
                      <Line
                        key={plan.id}
                        title={plan.image}
                        sub={
                          plan.artifact +
                          " · planned " +
                          new Date(plan.created * 1000).toLocaleString()
                        }
                      >
                        <Button
                          disabled={busy}
                          onClick={() =>
                            perform(async () => {
                              setRollback(undefined);
                              if (destination) {
                                const current = await scoped<App>(
                                  p,
                                  destination,
                                  "hosting",
                                );
                                setRollback(
                                  await scoped<Plan>(
                                    p,
                                    destination,
                                    "promote_app",
                                    {
                                      source: target,
                                      release: plan.id,
                                      expected: current.id || "",
                                    },
                                  ),
                                );
                              } else {
                                setRollback(
                                  await act<Plan>("revert_app", {
                                    release: plan.id,
                                    expected: app.id || "",
                                  }),
                                );
                              }
                            })
                          }
                        >
                          {destination ? "Review promotion" : "Review rollback"}
                        </Button>
                      </Line>
                    ))}
                    {rollback && (
                      <div className="setupBody">
                        <p>
                          Deploy {rollback.image} to{" "}
                          {destination
                            ? label(targets.find((w) => w.id === destination)!)
                            : resource.name}
                          . Bindings use the target’s secret versions.
                          Connections close and writable layers are discarded.
                          Volume contents stay at their current state.
                        </p>
                        <pre>{JSON.stringify(rollback, null, 2)}</pre>
                        <Button
                          primary
                          disabled={busy}
                          onClick={() =>
                            destination
                              ? perform(async () => {
                                  await scoped(p, destination, "apply_app", {
                                    plan: rollback.id,
                                  });
                                  open(destination);
                                })
                              : change("apply_app", { plan: rollback.id })
                          }
                        >
                          {destination ? "Apply promotion" : "Apply rollback"}
                        </Button>
                      </div>
                    )}
                  </Panel>
                )}
              </>
            )}
            {view === "secrets" && (
              <Panel
                title={
                  resource.kind === "site"
                    ? "Private preview password"
                    : "Runtime secrets"
                }
              >
                {Object.entries(site.secrets).map(([key, v]) => (
                  <Line key={key} title={key} sub={"Version " + v} />
                ))}
                <form
                  className="setupBody"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    const data = Object.fromEntries(new FormData(form));
                    form.reset();
                    void change("set_secret", data);
                  }}
                >
                  {resource.kind === "site" ? (
                    <input type="hidden" name="name" value="SITE_PASSWORD" />
                  ) : (
                    <label>
                      Secret name
                      <input
                        name="name"
                        required
                        pattern="[A-Z_][A-Z0-9_]{0,47}"
                      />
                    </label>
                  )}
                  <label>
                    {resource.kind === "site"
                      ? "Password (12 or more printable characters, no spaces)"
                      : "Secret value"}
                    <input
                      name="value"
                      required
                      type="password"
                      autoComplete="new-password"
                      minLength={resource.kind === "site" ? 12 : 1}
                    />
                  </label>
                  <small>
                    {resource.kind === "site"
                      ? "Replacing the password affects all private releases immediately."
                      : "Save the same name to rotate. Select the secret in configuration and redeploy to use the new value."}
                  </small>
                  <Button type="submit" disabled={busy}>
                    Save secret
                  </Button>
                </form>
              </Panel>
            )}
          </>
        )}
      </div>
    </>
  );
}
