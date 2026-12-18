import { Button } from "../../components/Button";
import { confirmAction, show } from "../../components/dialogs/dialogState";
import { Info, Line, Panel } from "../../components/Panel";
import type { Project, Table } from "../../domain/types";
import { id } from "../../domain/values";
import { go } from "../../state/navigation";
import { audit } from "../../state/operations";
import { database, ident, types } from "./schema";

export function create(p: Project) {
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

export function edit(p: Project, t: Table, row?: Record<string, string>) {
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

export function policy(p: Project, t: Table) {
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

export function access(p: Project) {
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
