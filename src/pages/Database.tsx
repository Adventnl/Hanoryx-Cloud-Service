import { demoMode } from "../state/workspace";
import { Backend } from "../live/Backend";
import { KeyRound, Plus, Table2, Trash2 } from "lucide-react";
import { Button } from "../components/Button";
import { confirmAction, show } from "../components/dialogs/dialogState";
import { Empty, Info, Line, Panel } from "../components/Panel";
import { Tabs } from "../components/Tabs";
import type { Project } from "../domain/types";
import { database, ident, types } from "../features/database/schema";
import { SQL } from "../features/database/SqlEditor";
import { access, create, policy } from "../features/database/tableActions";
import { Grid } from "../features/database/TableGrid";
import { go, route } from "../state/navigation";
import { audit } from "../state/operations";

export function DatabaseView({ p }: { p: Project }) {
  return demoMode ? (
    <DemoDatabaseView p={p} />
  ) : (
    <Backend project={p} view="Database" />
  );
}

function DemoDatabaseView({ p }: { p: Project }) {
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
