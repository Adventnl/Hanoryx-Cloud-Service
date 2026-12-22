import { useState, useEffect, useRef, type FormEvent } from "react";
import {
  selectQuery,
  insertQuery,
  updateQuery,
} from "../../vendor/supabase/studio/packages/pg-meta/src/query/Query.utils";
import { Website, type Site } from "./Website";
import { Button } from "../components/Button";
import { List } from "../components/List";
import { Empty, Line, Panel } from "../components/Panel";
import { Status as StatusBadge } from "../components/Status";
import { Tabs } from "../components/Tabs";
import type { Project } from "../domain/types";
import { go } from "../state/navigation";
import { render } from "../state/workspace";
import { expireSession } from "../state/ownerSession";
import { request } from "../api/client";

const labels = {
  database: "Database",
  auth: "Auth",
  rest: "REST",
  storage: "Storage",
};
type Service = keyof typeof labels;
type Status = {
  services: Partial<Record<Service, string>>;
  database: string;
  role: string;
  url: string;
  anon: string;
  disks?: string;
  offline?: boolean;
  observed?: number;
};
type Row = Record<string, unknown>;
type Table = {
  name: string;
  schema: string;
  primary_keys: { name: string }[];
  columns: { name: string; data_type: string }[];
  rls_enabled: boolean;
};
type Tab =
  | "Usage"
  | "Activity"
  | "Releases"
  | "Website"
  | "Services"
  | "Tables"
  | "SQL"
  | "Policies"
  | "Users"
  | "Buckets"
  | "Connect";
export type BackendView =
  Tab | "Database" | "Secrets" | "SiteControls" | "Site" | "Files" | "Disks";
const databaseTabs = ["Tables", "SQL", "Policies"] as const;
const costs = {
  database: "Shared PostgreSQL and metadata · ~191 MB",
  auth: "Password sign-in · ~11 MB",
  rest: "PostgREST · ~13 MB",
  storage: "Private files · ~95 MB",
};
function Grid({
  rows,
  action,
  label,
}: {
  rows: Row[];
  action?: (row: Row) => void;
  label?: string;
}) {
  if (!rows.length) return <p>No rows.</p>;
  const keys = Object.keys(rows[0]);
  return (
    <div className="live-scroll">
      <table>
        <thead>
          <tr>
            {keys.map((k) => (
              <th key={k}>{k}</th>
            ))}
            {action && <th scope="col">Actions</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {keys.map((k) => (
                <td key={k}>
                  {typeof row[k] === "string" ? row[k] : JSON.stringify(row[k])}
                </td>
              ))}
              {action && (
                <td>
                  <Button onClick={() => action(row)}>{label}</Button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function Backend({
  project,
  view,
  readings,
  initialRuntime,
  initialSite,
}: {
  initialRuntime?: Project["runtime"];
  initialSite?: Site;
  readings?: { rows?: Row[]; error?: string };
  project: Project;
  view: BackendView;
}) {
  const [site, setSite] = useState<Site | undefined>(initialSite);
  const [state, setState] = useState<Status | undefined>(
    initialRuntime
      ? { database: "", role: "", url: "", anon: "", ...initialRuntime }
      : undefined,
  );
  const initialTab: Tab =
    view === "Database"
      ? "Tables"
      : ["Secrets", "Site", "SiteControls", "Files"].includes(view)
        ? "Website"
        : view === "Disks"
          ? "Services"
          : (view as Tab);
  const [tab, setTab] = useState<Tab>(initialTab);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [job, setJob] = useState("");
  const [sql, setSql] = useState("select current_database(), current_user;");
  const [loadedRows, setRows] = useState<Row[]>();
  const rows = readings
    ? readings.rows?.filter((row) =>
        view === "Releases"
          ? /^(install_app|apply_app|publish|deploy|rollback|unpublish|check_update)( · [a-f0-9-]+)?$/.test(
              String(row.action),
            )
          : view !== "Usage" ||
            project.runtime?.services.database ||
            !String(row.service).startsWith("Shared "),
      )
    : loadedRows;
  const [tables, setTables] = useState<Table[]>([]);
  const [table, setTable] = useState<Table>();
  const [original, setOriginal] = useState<Row>();
  const [draft, setDraft] = useState("");
  const active = useRef(true);
  const running = useRef(false);

  function observe(status: Status) {
    setState(status);
    if (!active.current) return;
    project.runtime = status;
    render();
  }

  async function call<T>(action: string, params: Row = {}) {
    const res = await request<{ data: T; operation?: { id: string } }>(
      "/projects/" + project.id + "/backend",
      {
        method: "POST",
        headers: { "idempotency-key": crypto.randomUUID() },
        body: JSON.stringify({ action, ...params }),
      },
    );
    if (res.operation) setJob(res.operation.id);
    return res.data;
  }
  async function run(name: string, fn: () => Promise<void>) {
    if (running.current) return false;
    running.current = true;
    setJob("");
    setError("");
    setBusy(name);
    try {
      await fn();
      return true;
    } catch (e) {
      if (active.current && !expireSession(e))
        setError(e instanceof Error ? e.message : "Connection failed.");
      return false;
    } finally {
      running.current = false;
      setBusy("");
    }
  }
  async function load(next: Tab) {
    if (
      next === "Services" ||
      next === "Connect" ||
      view === "Database" ||
      next === "Users" ||
      next === "Buckets"
    ) {
      const status = await call<Status>("status");
      observe(status);
      if (
        status.offline ||
        (view === "Database" && status.services.database !== "ready") ||
        (next === "Users" && status.services.auth !== "ready") ||
        (next === "Buckets" && status.services.storage !== "ready")
      )
        return;
    }
    if (next === "Releases") {
      const history = await call<Row[]>("activity");
      setRows(
        history.filter((row) =>
          /^(install_app|apply_app|publish|deploy|rollback|unpublish|check_update)( · [a-f0-9-]+)?$/.test(
            String(row.action),
          ),
        ),
      );
    }
    if (next === "Website") setSite(await call("web"));
    if (next === "Tables") setTables(await call("tables"));
    if (next === "Usage") {
      const rows = await call<Row[]>("usage");
      setRows(
        project.runtime?.services.database
          ? rows
          : rows.filter((row) => !String(row.service).startsWith("Shared ")),
      );
    }
    if (["Activity", "Users", "Buckets", "Policies"].includes(next))
      setRows(await call(next.toLowerCase()));
  }

  function open(next: Tab) {
    setTab(next);
    setRows(undefined);
    setTable(undefined);
    setDraft("");
    setTables([]);
    void run("Loading", () => load(next));
  }

  useEffect(() => {
    active.current = true;
    if (!readings && !initialRuntime && !initialSite) open(initialTab);
    return () => {
      active.current = false;
    };
  }, []);

  useEffect(() => {
    if (initialRuntime)
      setState({
        database: "",
        role: "",
        url: "",
        anon: "",
        ...initialRuntime,
      });
  }, [initialRuntime]);
  useEffect(() => {
    if (initialSite) setSite(initialSite);
  }, [initialSite]);

  function change(service: Service, action: string) {
    if (
      action === "stop" &&
      !confirm("Stop " + labels[service] + " for " + project.name + "?")
    )
      return;
    run(labels[service] + " · " + action, async () =>
      observe(await call(action, { service })),
    );
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      values = Object.fromEntries(new FormData(form));
    run("Saving", async () => {
      await call(tab === "Users" ? "create_user" : "create_bucket", values);
      form.reset();
      setRows(await call(tab.toLowerCase()));
    });
  }
  function remove(row: Row) {
    if (
      !confirm(
        "Delete " + (row.email ?? row.name) + " from " + project.name + "?",
      )
    )
      return;
    run("Deleting", async () => {
      if (tab === "Users") await call("delete_user", { user: row.id });
      else await call("delete_bucket", { name: row.name });
      setRows(await call(tab.toLowerCase()));
    });
  }
  async function browse(t: Table) {
    setTable(t);
    setRows(undefined);
    setDraft("");
    setRows(
      await call("query", {
        sql: selectQuery(t, undefined, {
          pagination: { limit: 100, offset: 0 },
        }),
      }),
    );
  }
  function save() {
    if (!table) return;
    run("Saving", async () => {
      const value = JSON.parse(draft) as Row;
      if (
        !value ||
        Array.isArray(value) ||
        typeof value !== "object" ||
        !Object.keys(value).length
      )
        throw Error("Enter a JSON object with column names.");
      const statement = original
        ? updateQuery(table, value, {
            filters: table.primary_keys.map((k) => ({
              column: k.name,
              operator: "=",
              value: original[k.name],
            })),
            returning: true,
          })
        : insertQuery(table, [value], { returning: true });
      const result = await call<Row[]>("query", { sql: statement });
      if (result.length !== 1) throw Error("Row changed. Reload the table.");
      await browse(table);
    });
  }
  const s = state?.services ?? {};
  const unavailable =
    state &&
    (view === "Database" && s.database !== "ready"
      ? "Database"
      : tab === "Users" && s.auth !== "ready"
        ? "Authentication"
        : tab === "Buckets" && s.storage !== "ready"
          ? "Storage"
          : tab === "Connect" && !state.anon
            ? "Database"
            : undefined);
  return (
    <Panel
      className="live-backend"
      title={
        tab === "Services"
          ? view === "Disks"
            ? "Server disks"
            : "Services"
          : undefined
      }
      action={
        tab === "Services" &&
        !error && (
          <Button disabled={!!busy} onClick={() => open(tab)}>
            Refresh
          </Button>
        )
      }
    >
      {view === "Database" && s.database === "ready" && (
        <Tabs
          items={[...databaseTabs]}
          value={tab}
          change={(next) => {
            if (!busy) open(next as Tab);
          }}
        />
      )}
      {readings?.error && <p role="alert">{readings.error}</p>}
      {readings && !rows && !readings.error && <p role="status">Loading…</p>}
      {busy && <p role="status">{busy}…</p>}
      {error && (
        <div className="actions">
          <p role="alert">{error}</p>
          <Button disabled={!!busy} onClick={() => open(tab)}>
            Refresh
          </Button>
        </div>
      )}
      {unavailable && (
        <Empty title={unavailable + " unavailable"}>
          <Button onClick={() => go("applications", project, "bindings")}>
            Manage services
          </Button>
        </Empty>
      )}
      {tab === "Website" && site && (
        <Website
          site={site}
          view={view}
          busy={!!busy}
          change={(action, params) =>
            run("Updating", async () => setSite(await call(action, params)))
          }
        />
      )}
      {state &&
        view === "Disks" &&
        (state.disks ? (
          <pre>{state.disks}</pre>
        ) : (
          <p>Disk usage unavailable.</p>
        ))}
      {state && tab === "Services" && view !== "Disks" && (
        <>
          {state.offline && !Object.keys(s).length && (
            <p>The runtime is unavailable for this project.</p>
          )}
          {!state.offline && (
            <>
              {(Object.keys(labels) as Service[]).map((k) => (
                <Line key={k} title={labels[k]} sub={costs[k]}>
                  <StatusBadge
                    value={
                      s[k]
                        ? s[k][0].toUpperCase() + s[k].slice(1)
                        : "Not enabled"
                    }
                  />
                  {s[k] && k !== "database" ? (
                    <div className="actions">
                      <Button
                        disabled={!!busy}
                        onClick={() =>
                          change(k, s[k] === "ready" ? "restart" : "start")
                        }
                      >
                        {s[k] === "ready" ? "Restart" : "Start"}
                      </Button>
                      {s[k] === "ready" && (
                        <Button
                          disabled={!!busy}
                          onClick={() => change(k, "stop")}
                        >
                          Stop
                        </Button>
                      )}
                    </div>
                  ) : (
                    s[k] !== "ready" && (
                      <Button
                        disabled={
                          !!busy ||
                          (k !== "database" && s.database !== "ready") ||
                          (k === "storage" && s.auth !== "ready")
                        }
                        onClick={() => change(k, "enable")}
                      >
                        {s[k] ? "Repair" : "Enable " + labels[k]}
                      </Button>
                    )
                  )}
                </Line>
              ))}
              {state.observed && (
                <small>
                  Checked {new Date(state.observed * 1000).toLocaleTimeString()}
                </small>
              )}
              {state.disks && (
                <details>
                  <summary>Server disks</summary>
                  <pre>{state.disks}</pre>
                </details>
              )}
            </>
          )}
        </>
      )}
      {!unavailable && state && ["Tables", "SQL", "Policies"].includes(tab) && (
        <p>
          <code>
            {state.database} · {state.role}
          </code>
        </p>
      )}
      {s.database === "ready" && tab === "Tables" && (
        <>
          <div className="live-tabs">
            {tables.map((t) => (
              <Button
                disabled={!!busy}
                key={t.name}
                aria-pressed={t === table}
                onClick={() => run("Loading", () => browse(t))}
              >
                {t.name}
              </Button>
            ))}
            {!busy && !tables.length && (
              <p>No tables in app. Create one in SQL.</p>
            )}
          </div>
          {table && (
            <>
              <p>
                {table.columns
                  .map((c) => c.name + " · " + c.data_type)
                  .join(" / ")}{" "}
                · RLS {table.rls_enabled ? "on" : "off"}
              </p>
              <Button
                disabled={!!busy}
                onClick={() => {
                  setOriginal(undefined);
                  setDraft("{}");
                }}
              >
                Insert row
              </Button>
              {draft !== "" && (
                <>
                  <textarea
                    aria-label="Row JSON"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value || " ")}
                  />
                  <Button primary disabled={!!busy} onClick={save}>
                    Save row
                  </Button>
                  <Button onClick={() => setDraft("")}>Cancel</Button>
                </>
              )}
            </>
          )}
        </>
      )}
      {s.database === "ready" && tab === "SQL" && (
        <>
          <textarea
            aria-label="SQL"
            spellCheck={false}
            value={sql}
            onChange={(e) => setSql(e.target.value)}
          />
          <Button
            primary
            disabled={!!busy || !sql.trim()}
            onClick={() => {
              if (
                /\b(drop|delete|truncate|alter|update)\b/i.test(sql) &&
                !confirm(
                  "Run this change on " +
                    project.name +
                    " (" +
                    state?.database +
                    ")?",
                )
              )
                return;
              setRows(undefined);
              run("Running", async () => setRows(await call("query", { sql })));
            }}
          >
            Run SQL
          </Button>
        </>
      )}
      {state && !unavailable && (tab === "Users" || tab === "Buckets") && (
        <form className="form" onSubmit={submit}>
          {tab === "Users" ? (
            <>
              <strong>Registration closed</strong>
              <label>
                Email
                <input required type="email" name="email" />
              </label>
              <label>
                Password
                <input
                  required
                  type="password"
                  name="password"
                  minLength={8}
                  autoComplete="new-password"
                />
              </label>
            </>
          ) : (
            <label>
              Private bucket
              <input
                required
                name="name"
                pattern="[a-zA-Z0-9\-]+"
                maxLength={63}
              />
            </label>
          )}
          <Button primary type="submit" disabled={!!busy}>
            {tab === "Users" ? "Create confirmed user" : "Create bucket"}
          </Button>
        </form>
      )}
      {rows && (tab === "Activity" || tab === "Releases") && (
        <List
          rows={rows}
          search={(row) => [row.action, row.status, row.operation].join(" ")}
          placeholder={
            tab === "Releases"
              ? "Search deployment history"
              : "Search operations"
          }
          empty={
            tab === "Releases"
              ? "No deployments in recent operations"
              : "No operations"
          }
        >
          {(row) => (
            <Line
              key={String(row.operation)}
              title={String(row.action)}
              sub={String(row.updated_utc) + " UTC"}
              onClick={() => go("operations", project, String(row.operation))}
            >
              <StatusBadge
                value={String(row.status).replace(/^./, (letter) =>
                  letter.toUpperCase(),
                )}
              />
            </Line>
          )}
        </List>
      )}
      {rows && tab !== "Activity" && tab !== "Releases" && (
        <Grid
          rows={rows}
          label={tab === "Tables" ? "Edit" : "Delete"}
          action={
            busy
              ? undefined
              : tab === "Users" || tab === "Buckets"
                ? remove
                : tab === "Tables" && table?.primary_keys.length
                  ? (row) => {
                      setOriginal(row);
                      setDraft(JSON.stringify(row, null, 2));
                    }
                  : undefined
          }
        />
      )}
      {state?.anon && tab === "Connect" && (
        <>
          <h3>Supabase JS</h3>
          <pre>{`import { createClient } from '@supabase/supabase-js'
const client = createClient(
  '${state.url}',
  '${state.anon}',
  { db: { schema: 'app' }, auth: { storageKey: '${state.database}' } }
)`}</pre>
          <p>
            Use SSH forwarding on port 7481. Store files under{" "}
            <code>user-id/filename</code>.
          </p>
        </>
      )}
      {job && (
        <div className="actions">
          <small role="status">Completed · {job}</small>
          <Button onClick={() => go("operations", project, job)}>
            View operation
          </Button>
        </div>
      )}
    </Panel>
  );
}
