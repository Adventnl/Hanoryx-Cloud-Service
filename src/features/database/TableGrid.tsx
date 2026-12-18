import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { Button } from "../../components/Button";
import { confirmAction } from "../../components/dialogs/dialogState";
import { Empty } from "../../components/Panel";
import type { Project, Table } from "../../domain/types";
import { audit } from "../../state/operations";
import { database } from "./schema";
import { edit } from "./tableActions";

export function Grid({ p, t }: { p: Project; t: Table }) {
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
