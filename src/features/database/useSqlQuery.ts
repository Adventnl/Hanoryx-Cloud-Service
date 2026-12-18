import { useState } from "react";
import { confirmAction } from "../../components/dialogs/dialogState";
import type { Project } from "../../domain/types";
import { audit } from "../../state/operations";
import { db } from "../../state/workspace";
import { database } from "./schema";

export function useSqlQuery(p: Project) {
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
  return { query, set, result, running, run };
}
