import { useState, useEffect, useRef, type FormEvent } from "react";
import {
  selectQuery,
  insertQuery,
  updateQuery,
} from "../../vendor/supabase/studio/packages/pg-meta/src/query/Query.utils";
import { Website, type Site } from "./Website";
import { Button } from "../components/Button";
import { request, ApiError, type Project } from "./api";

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
  observed: number;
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
  | "Website"
  | "Services"
  | "Tables"
  | "SQL"
  | "Policies"
  | "Users"
  | "Buckets"
  | "Connect";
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
            {action && <th />}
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
  onExpired,
}: {
  project: Project;
  onExpired: (e: unknown) => void;
}) {
  const [site, setSite] = useState<Site>();
  const [state, setState] = useState<Status>();
  const [tab, setTab] = useState<Tab>("Services");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [job, setJob] = useState("");
  const [sql, setSql] = useState("select current_database(), current_user;");
  const [rows, setRows] = useState<Row[]>();
  const [tables, setTables] = useState<Table[]>([]);
  const [table, setTable] = useState<Table>();
  const [original, setOriginal] = useState<Row>();
  const [draft, setDraft] = useState("");
  const active = useRef(true);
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
    setJob("");
    setError("");
    setBusy(name);
    try {
      await fn();
    } catch (e) {
      if (active.current && e instanceof ApiError && e.status === 401)
        onExpired(e);
      else setError(e instanceof Error ? e.message : "Connection failed.");
    } finally {
      setBusy("");
    }
  }
  function open(next: Tab) {
    setTab(next);
    setRows(undefined);
    setTable(undefined);
    setDraft("");
    run("Loading", async () => {
      if (next === "Services" || next === "Website") {
        if (next === "Services") setState(await call("status"));
        if (next === "Website") setSite(await call("web"));
      }
      if (next === "Tables") {
        setTables([]);
        setTables(await call("tables"));
      }
      if (
        next === "Usage" ||
        next === "Activity" ||
        next === "Users" ||
        next === "Buckets" ||
        next === "Policies"
      )
        setRows(await call(next.toLowerCase()));
    });
  }
  useEffect(() => {
    active.current = true;
    open("Services");
    return () => {
      active.current = false;
    };
  }, []);
  function change(service: Service, action: string) {
    if (
      action === "stop" &&
      !confirm("Stop " + labels[service] + " for " + project.name + "?")
    )
      return;
    run(labels[service] + " · " + action, async () =>
      setState(await call(action, { service })),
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
  const tabs: Tab[] = ["Services"];
  if (s.database === "ready") tabs.push("Tables", "SQL", "Policies");
  if (s.auth === "ready") tabs.push("Users");
  if (s.storage === "ready") tabs.push("Buckets");
  if (state && !state.offline) tabs.push("Website", "Usage", "Activity");
  if (state?.anon) tabs.push("Connect");
  return (
    <div className="live-backend">
      <nav aria-label="Backend">
        {tabs.map((t) => (
          <Button
            key={t}
            aria-pressed={tab === t}
            disabled={!!busy}
            onClick={() => open(t)}
          >
            {t}
          </Button>
        ))}
      </nav>
      {busy && <p role="status">{busy}…</p>}
      {error && (
        <p className="live-error" role="alert">
          {error}
        </p>
      )}
      {tab === "Website" && site && (
        <Website
          site={site}
          busy={!!busy}
          change={(action, params) =>
            run("Updating", async () => setSite(await call(action, params)))
          }
        />
      )}
      {state && tab === "Services" && (
        <>
          {state.offline && !Object.keys(s).length && (
            <p>No capabilities enabled.</p>
          )}
          {!state.offline && (
            <>
              {(Object.keys(labels) as Service[]).map((k) => (
                <div className="live-service" key={k}>
                  <div>
                    <strong>{labels[k]}</strong>
                    <small>{s[k] ?? costs[k]}</small>
                  </div>
                  {s[k] && k !== "database" ? (
                    <div>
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
                </div>
              ))}
              <small>
                Checked {new Date(state.observed * 1000).toLocaleTimeString()}
              </small>
              <Button disabled={!!busy} onClick={() => open("Services")}>
                Refresh
              </Button>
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
      {state && ["Tables", "SQL", "Policies"].includes(tab) && (
        <p>
          <code>
            {state.database} · {state.role}
          </code>
        </p>
      )}
      {tab === "Tables" && (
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
      {tab === "SQL" && (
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
      {(tab === "Users" || tab === "Buckets") && (
        <form className="live-form" onSubmit={submit}>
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
      {rows && (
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
      {state && tab === "Connect" && (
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
      {job && <small>Completed · {job}</small>}
    </div>
  );
}
