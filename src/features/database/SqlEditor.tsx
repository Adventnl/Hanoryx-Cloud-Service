import { Play } from "lucide-react";
import { Button } from "../../components/Button";
import { Empty, Line, Panel } from "../../components/Panel";
import type { Project } from "../../domain/types";
import { useSqlQuery } from "./useSqlQuery";

export function SQL({ p }: { p: Project }) {
  const { query, set, result, running, run } = useSqlQuery(p);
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
