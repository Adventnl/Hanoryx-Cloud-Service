import { Plus, Terminal } from "lucide-react";
import { Button } from "../components/Button";
import { Empty, Line, Panel } from "../components/Panel";
import { Status } from "../components/Status";
import type { Project } from "../domain/types";
import { ago } from "../domain/values";
import { createSession } from "../features/development/sessionActions";
import { SessionDetails } from "../features/development/SessionDetails";
import { SessionPreview } from "../features/development/SessionPreview";
import { go, route } from "../state/navigation";

export function Development({ p }: { p: Project }) {
  const { detail, tab } = route(),
    s = p.sessions.find((s) => s.id === detail);
  if (!s)
    return (
      <>
        <Panel
          title="Codex sessions"
          action={
            <Button primary icon={Plus} onClick={() => createSession(p)}>
              New session
            </Button>
          }
        >
          {p.sessions.map((s) => (
            <Line
              key={s.id}
              title={s.title}
              sub={ago(s.start)}
              icon={<Terminal />}
              onClick={() => go("development", p, s.id)}
            >
              <Status value={s.state} />
            </Line>
          ))}
          {!p.sessions.length && <Empty title="No sessions" />}
        </Panel>
        <Panel>
          <Line title="CodeMachi" sub="Adapter unavailable">
            <Status value="Not connected" />
          </Line>
        </Panel>
      </>
    );
  if (tab === "preview") return <SessionPreview p={p} s={s} />;
  return <SessionDetails p={p} s={s} />;
}
