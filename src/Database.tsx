import { useState } from "react";
import {
  Table2,
  Plus,
  Play,
  ChevronLeft,
  ChevronRight,
  Search,
  ArrowUpDown,
  Trash2,
  KeyRound,
} from "lucide-react";
import { route, go, audit, db } from "./store";
import { id, type Project, type Table } from "./model";
import {
  Tabs,
  Panel,
  Line,
  Button,
  Info,
  Empty,
  show,
  confirmAction,
  Status,
  Clipboard,
} from "./ui";

const ident = "[a-z_][a-z0-9_]*";
const types = ["text", "integer", "boolean", "uuid", "timestamp"];
const database = (p: Project) => "hc_" + p.id;
function create(p: Project) {
  show({
    title: "Create table",
    fields: [
      { label: "Name", pattern: ident },
      {
        label: "Columns",
        type: "textarea",
        value: "id uuid\nname text",
        hint: "One name and type per line. " + types.join(", "),
      },
    ],
    submit: "Create table",
    run: (v) => {
      if (p.tables.some((t) => t.name === v.Name))
        return "Table already exists.";
      const cols: Record<string, string> = {};
      for (const def of v.Columns.trim().split("\n")) {
        const [col, type, extra] = def.trim().split(/\s+/);
        if (
          !new RegExp("^" + ident + "$").test(col) ||
          !types.includes(type) ||
          extra ||
          col in cols
        )
          return "Invalid or duplicate column.";
        cols[col] = type;
      }
      p.tables.push({ name: v.Name, cols, rows: [], rls: true, policies: [] });
      audit(p, "Created " + v.Name);
      go("database", p, "tables", v.Name);
    },
  });
}
function edit(p: Project, t: Table, row?: Record<string, string>) {
  show({
    title: row ? "Edit row" : "Insert row",
    fields: Object.entries(t.cols).map(([label, type]) => ({
      label,
      value:
        row?.[label] ??
        (type === "uuid"
          ? id()
          : type === "timestamp"
            ? new Date().toISOString()
            : undefined),
      options: type === "boolean" ? ["true", "false"] : undefined,
      type: type === "integer" ? "number" : "text",
      placeholder: type,
    })),
    submit: row ? "Save changes" : "Insert",
    run: (v) => {
      if (v.id && t.rows.some((r) => r !== row && r.id === v.id))
        return "Duplicate ID.";
      if (row) Object.assign(row, v);
      else t.rows.unshift({ ...v });
      audit(p, row ? "Row updated" : "Row inserted");
    },
  });
}
function Grid({ p, t }: { p: Project; t: Table }) {
  const [q, set] = useState(""),
    [page, jump] = useState(0),
    [sort, order] = useState(""),
    [desc, reverse] = useState(false);
  const matches = q
    ? t.rows.filter((r) =>
        Object.values(r).some((v) => v.toLowerCase().includes(q.toLowerCase())),
      )
    : t.rows;
  const rows = sort
    ? [...matches].sort(
        (a, b) =>
          a[sort].localeCompare(b[sort], undefined, { numeric: true }) *
          (desc ? -1 : 1),
      )
    : matches;
  const max = Math.max(0, Math.ceil(rows.length / 25) - 1),
    n = Math.min(page, max);
  return (
    <section className="panel grow">
      <div className="tools">
        <label className="search">
          <Search size={15} />
          <input
            value={q}
            onChange={(e) => {
              set(e.target.value);
              jump(0);
            }}
            placeholder="Filter rows"
            aria-label="Filter rows"
          />
        </label>
        <Button icon={Plus} primary onClick={() => edit(p, t)}>
          Insert row
        </Button>
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {Object.entries(t.cols).map(([c, type]) => (
                <th key={c}>
                  <button
                    onClick={() => {
                      reverse(c === sort && !desc);
                      order(c);
                    }}
                  >
                    {c} <small>{type}</small> <ArrowUpDown size={12} />
                  </button>
                </th>
              ))}
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(n * 25, n * 25 + 25).map((row, i) => (
              <tr key={i}>
                {Object.keys(t.cols).map((c) => (
                  <td key={c}>
                    <button onClick={() => edit(p, t, row)}>{row[c]}</button>
                  </td>
                ))}
                <td>
                  <Button
                    icon={Trash2}
                    aria-label="Delete row"
                    className="ghost"
                    onClick={() =>
                      confirmAction(
                        "Delete row?",
                        database(p) + " / " + t.name,
                        () => {
                          t.rows = t.rows.filter((r) => r !== row);
                          audit(p, "Row deleted");
                        },
                        "Delete",
                      )
                    }
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && <Empty title="No rows" />}
      <div className="pager">
        {rows.length} rows · Page {n + 1} of {max + 1}
        <Button
          icon={ChevronLeft}
          aria-label="Previous page"
          disabled={!n}
          onClick={() => jump(n - 1)}
        />
        <Button
          icon={ChevronRight}
          aria-label="Next page"
          disabled={n === max}
          onClick={() => jump(n + 1)}
        />
      </div>
    </section>
  );
}
function SQL({ p }: { p: Project }) {
  const [query, set] = useState(
    p.queries[0] ||
      (p.tables.length
        ? "select * from public." + p.tables[0].name + " limit 25;"
        : "select 1;"),
  );
  const [result, output] = useState<Record<string, string>[] | string>(),
    [running, wait] = useState(false);
  function run() {
    const sql = query.trim().replace(/;$/, "");
    const select = sql.match(
      /^select\s+(\*|count\(\*\)|[\w, ]+)\s+from\s+(?:public\.)?(\w+)(?:\s+limit\s+(\d+))?$/i,
    );
    const drop = sql.match(/^drop table (?:public\.)?(\w+)$/i);
    const t = p.tables.find((t) => t.name === (select?.[2] || drop?.[1]));
    if (drop && t)
      return confirmAction(
        "Drop " + t.name + "?",
        p.name +
          " / " +
          database(p) +
          " · " +
          t.rows.length +
          " rows will be deleted.",
        () => {
          p.tables = p.tables.filter((x) => x !== t);
          output("Table removed");
          audit(p, "Dropped " + t.name);
        },
        "Drop table",
      );
    wait(true);
    window.setTimeout(() => {
      wait(false);
      if (!db.projects.includes(p) || p.archived || p.caps.Database !== "Ready")
        return output("Project changed. Run the query again.");
      if (/^select 1$/i.test(sql)) output([{ "?column?": "1" }]);
      else if (!select)
        return output(
          "Use SELECT columns FROM table, COUNT(*), LIMIT or DROP TABLE.",
        );
      else if (!t) return output("Table unavailable in " + database(p));
      else if (select[1].toLowerCase() === "count(*)")
        output([{ count: String(t.rows.length) }]);
      else {
        const cols =
          select[1] === "*"
            ? Object.keys(t.cols)
            : select[1].split(",").map((c) => c.trim());
        if (cols.some((c) => !Object.hasOwn(t.cols, c)))
          return output("Column not found.");
        output(
          t.rows
            .slice(0, Math.min(100, Number(select[3] ?? 100)))
            .map((row) => Object.fromEntries(cols.map((c) => [c, row[c]]))),
        );
      }
      p.queries = [query, ...p.queries.filter((q) => q !== query)].slice(0, 12);
      audit(p, "SQL query completed");
    }, 360);
  }
  return (
    <>
      <Panel
        title="Query"
        action={
          <Button primary icon={Play} disabled={running} onClick={run}>
            {running ? "Running…" : "Run query"}
          </Button>
        }
      >
        <textarea
          className="editor"
          aria-label="SQL query"
          spellCheck={false}
          value={query}
          onChange={(e) => set(e.target.value)}
          onKeyDown={(e) => {
            if (!running && (e.metaKey || e.ctrlKey) && e.key === "Enter")
              run();
          }}
        />
        <div className="foot">Results limited to 100 rows · ⌘ Enter</div>
      </Panel>
      {result && (
        <Panel title="Results">
          {typeof result === "string" ? (
            <p className="pad">{result}</p>
          ) : result.length ? (
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    {Object.keys(result[0]).map((k) => (
                      <th key={k}>{k}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.map((r, i) => (
                    <tr key={i}>
                      {Object.entries(r).map(([k, v]) => (
                        <td key={k}>{v}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty title="0 rows" />
          )}
        </Panel>
      )}
      {!!p.queries.length && (
        <Panel title="History">
          {p.queries.map((q) => (
            <Line key={q} title={<code>{q}</code>} onClick={() => set(q)} />
          ))}
        </Panel>
      )}
    </>
  );
}
function policy(p: Project, t: Table) {
  show({
    title: "New policy",
    fields: [
      { label: "Name" },
      { label: "Role", options: ["authenticated", "anon"] },
      { label: "Action", options: ["SELECT", "INSERT", "UPDATE", "DELETE"] },
      { label: "Expression", value: "auth.uid() = id" },
    ],
    submit: "Add policy",
    run: (v) => {
      if (t.policies.some((x) => x.name === v.Name))
        return "Duplicate policy name.";
      t.policies.push({
        name: v.Name,
        role: v.Role,
        action: v.Action,
        using: v.Expression,
      });
      audit(p, "Policy created");
    },
  });
}
function access(p: Project) {
  return (
    <Panel title="Database access">
      <Info
        rows={{
          Database: database(p),
          Cluster: "hc-main · PostgreSQL 16 · Auckland",
          Owner: "Hanoryx · " + p.name,
          Connections: "4 / 20",
          Extensions: "pgcrypto · uuid-ossp",
          "Admin role": "admin_" + p.id,
          "Runtime role": "app_" + p.id,
          "Credential reference":
            p.key > 0 ? "db_" + p.id + " · v" + p.key : "Revoked",
          "Recovery check": "Local copy · Off-host copy unavailable",
        }}
      />
      <Line title="Runtime credentials">
        <Button
          onClick={() =>
            confirmAction(
              "Rotate credentials?",
              p.name + " · Reconnect trusted runtimes.",
              () => {
                p.key = Math.abs(p.key) + 1;
                audit(p, "Database credentials rotated");
              },
              "Rotate",
              false,
            )
          }
        >
          Rotate
        </Button>
        <Button
          danger
          disabled={p.key < 0}
          onClick={() =>
            confirmAction(
              "Revoke access?",
              p.name + " · Existing clients will lose access.",
              () => {
                p.key = -p.key;
                audit(p, "Database credentials revoked");
              },
              "Revoke",
            )
          }
        >
          Revoke
        </Button>
      </Line>
    </Panel>
  );
}
export function DatabaseView({ p }: { p: Project }) {
  const { detail, tab } = route(),
    tabs = ["Table editor", "SQL editor", "Schema", "Policies", "Settings"],
    keys = ["tables", "sql", "schema", "policies", "settings"],
    n = Math.max(0, keys.indexOf(detail));
  const t = p.tables.find((x) => x.name === tab) ?? p.tables[0];
  return (
    <>
      <div className="context">
        <KeyRound size={15} />
        {p.name} / <code>{database(p)}</code> · Project admin
      </div>
      <Tabs
        items={tabs}
        value={tabs[n]}
        change={(x) => go("database", p, keys[tabs.indexOf(x)], t?.name)}
      />
      {n === 0 && (
        <div className="studio">
          <Panel
            title="public"
            action={
              <Button
                icon={Plus}
                title="Create table"
                aria-label="Create table"
                onClick={() => create(p)}
              />
            }
          >
            {p.tables.map((x) => (
              <button
                key={x.name}
                aria-pressed={t === x}
                onClick={() => go("database", p, "tables", x.name)}
              >
                <Table2 size={16} />
                {x.name}
              </button>
            ))}
          </Panel>
          {t ? (
            <Grid p={p} t={t} key={t.name} />
          ) : (
            <Empty title="No tables">
              <Button onClick={() => create(p)}>Create table</Button>
            </Empty>
          )}
        </div>
      )}
      {n === 1 && <SQL p={p} />}
      {n === 2 && (
        <>
          <div className="actions">
            <Button icon={Plus} onClick={() => create(p)}>
              Create table
            </Button>
          </div>
          <div className="split">
            {p.tables.map((t) => (
              <Panel
                key={t.name}
                title={"public." + t.name}
                action={
                  <Button
                    icon={Plus}
                    aria-label="Add column"
                    onClick={() =>
                      show({
                        title: "Add column",
                        fields: [
                          { label: "Name", pattern: ident },
                          { label: "Type", options: types },
                        ],
                        run: (v) => {
                          if (v.Name in t.cols) return "Name unavailable.";
                          t.cols[v.Name] = v.Type;
                          t.rows.forEach((r) => (r[v.Name] = ""));
                          audit(p, "Column added");
                        },
                      })
                    }
                  />
                }
              >
                <Info rows={t.cols} />
                <Line
                  title={t.rows.length + " rows"}
                  onClick={() => go("database", p, "tables", t.name)}
                />
              </Panel>
            ))}
          </div>
        </>
      )}
      {n === 3 &&
        (p.tables.length ? (
          p.tables.map((t) => (
            <Panel
              key={t.name}
              title={t.name}
              action={
                <Button icon={Plus} onClick={() => policy(p, t)}>
                  New policy
                </Button>
              }
            >
              <Line
                title="Row level security"
                sub={t.rls ? "Enabled" : "Disabled"}
              >
                <Button
                  onClick={() =>
                    confirmAction(
                      "Change row access?",
                      t.name +
                        " · Review grants and policies before changing access.",
                      () => {
                        t.rls = !t.rls;
                        audit(p, "RLS updated");
                      },
                      t.rls ? "Disable" : "Enable",
                      t.rls,
                    )
                  }
                >
                  {t.rls ? "Disable" : "Enable"}
                </Button>
              </Line>
              {t.policies.map((x) => (
                <Line
                  key={x.name}
                  title={x.name}
                  sub={x.role + " · " + x.action + " · " + x.using}
                >
                  <Button
                    icon={Trash2}
                    aria-label="Remove policy"
                    onClick={() =>
                      confirmAction(
                        "Remove policy?",
                        x.name,
                        () => {
                          t.policies = t.policies.filter((y) => y !== x);
                          audit(p, "Policy removed");
                        },
                        "Remove",
                      )
                    }
                  />
                </Line>
              ))}
            </Panel>
          ))
        ) : (
          <Empty title="Create a table first" />
        ))}
      {n === 4 && access(p)}
    </>
  );
}
export function Rest({ p }: { p: Project }) {
  const base = "https://" + p.id + ".api.example/rest/v1";
  return (
    <>
      <Panel title="PostgREST" action={<Status value="Ready" />}>
        <Info
          rows={{
            Endpoint: (
              <>
                {base}
                <Clipboard text={base} />
              </>
            ),
            Database: database(p),
            Location: "Auckland, NZ",
            Authentication: "Project JWT",
            Role: p.rest.role,
            Schema: p.rest.schema,
            "Row limit": p.rest.limit,
            "Supabase SDK": "Unverified",
            Unsupported: "Realtime and edge functions",
          }}
        />
        <Line title="Access settings">
          <Button
            onClick={() =>
              show({
                title: "Access settings",
                fields: [
                  {
                    label: "Role",
                    options: ["authenticated", "anon"],
                    value: p.rest.role,
                  },
                  {
                    label: "Row limit",
                    type: "number",
                    min: 1,
                    max: 5000,
                    value: String(p.rest.limit),
                  },
                ],
                body: "Review table grants and RLS before allowing anonymous access.",
                run: (v) => {
                  p.rest.role = v.Role;
                  p.rest.limit = +v["Row limit"];
                  audit(p, "REST settings updated");
                },
              })
            }
          >
            Edit
          </Button>
        </Line>
      </Panel>
      <Panel title="Resources">
        {p.tables.map((t) => (
          <Line
            key={t.name}
            title={"GET /" + t.name}
            sub={t.rls ? "Row policies enabled" : "Row policies disabled"}
            onClick={() => go("database", p, "policies", t.name)}
          />
        ))}
        {!p.tables.length && (
          <Line title="Create a table" onClick={() => go("database", p)} />
        )}
      </Panel>
    </>
  );
}
