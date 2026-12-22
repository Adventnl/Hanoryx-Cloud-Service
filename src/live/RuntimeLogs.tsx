import { useState } from "react";
import { Panel, Line } from "../components/Panel";
import { Button } from "../components/Button";
import type { Project } from "../domain/types";
import { expireSession } from "../state/ownerSession";
import { scoped } from "./workload";
type Event = { at: string; level: string };
export function RuntimeLogs({ p, target }: { p: Project; target?: string }) {
  const [events, setEvents] = useState<Event[]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [issues, setIssues] = useState(false);
  async function read() {
    setBusy(true);
    setError("");
    try {
      setEvents(await scoped<Event[]>(p, target, "runtime_logs"));
    } catch (e) {
      if (!expireSession(e))
        setError(e instanceof Error ? e.message : "Logs unavailable.");
    } finally {
      setBusy(false);
    }
  }
  const visible = events?.filter(
    (e) => !issues || ["error", "warn", "warning", "fatal"].includes(e.level),
  );
  return (
    <Panel
      title="Runtime log events"
      action={
        <Button disabled={busy} onClick={read}>
          {busy ? "Reading…" : events ? "Refresh logs" : "Read logs"}
        </Button>
      }
    >
      <p className="pad">
        Up to 100 recent timestamps and severity levels. Message bodies are
        hidden to protect credentials.
      </p>
      {error && (
        <p role="alert" className="pad">
          {error}
        </p>
      )}
      {visible && (
        <>
          <label className="pad">
            <input
              type="checkbox"
              checked={issues}
              onChange={(e) => setIssues(e.target.checked)}
            />{" "}
            Warnings and errors only
          </label>
          <div className="live-scroll">
            {visible.length ? (
              visible.map((e, i) => <Line key={i} title={e.level} sub={e.at} />)
            ) : (
              <p className="pad">No matching log events.</p>
            )}
          </div>
        </>
      )}
    </Panel>
  );
}
