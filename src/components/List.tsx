import { ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import type { ReactNode as Node } from "react";
import { useState } from "react";
import { Button } from "./Button";
import { Empty } from "./Panel";

export function List<T>({
  rows,
  search,
  children,
  placeholder = "Search",
  empty = "No matches",
  filters,
  limit = 12,
}: {
  rows: T[];
  search: (r: T) => string;
  children: (r: T, i: number) => Node;
  placeholder?: string;
  empty?: string;
  filters?: Node;
  limit?: number;
}) {
  const [q, set] = useState(""),
    [page, jump] = useState(0);
  const list = q
    ? rows.filter((r) => search(r).toLowerCase().includes(q.toLowerCase()))
    : rows;
  const end = Math.max(0, Math.ceil(list.length / limit) - 1),
    n = Math.min(end, page);
  return (
    <>
      <div className="tools">
        <label className="search">
          <Search size={16} />
          <input
            aria-label={placeholder}
            placeholder={placeholder}
            value={q}
            onChange={(e) => {
              set(e.target.value);
              jump(0);
            }}
          />
          {q && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => set("")}
            >
              <X size={15} />
            </button>
          )}
        </label>
        {filters}
      </div>
      {list.length ? (
        list.slice(n * limit, (n + 1) * limit).map(children)
      ) : (
        <Empty title={q ? "No matches" : empty} />
      )}
      {end > 0 && (
        <div className="pager">
          {n * limit + 1}–{Math.min(list.length, (n + 1) * limit)} of{" "}
          {list.length}
          <Button
            icon={ChevronLeft}
            aria-label="Previous page"
            disabled={!n}
            onClick={() => jump(n - 1)}
          />
          <Button
            icon={ChevronRight}
            aria-label="Next page"
            disabled={n === end}
            onClick={() => jump(n + 1)}
          />
        </div>
      )}
    </>
  );
}
