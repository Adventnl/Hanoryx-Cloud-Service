import { Send } from "lucide-react";
import { useState } from "react";
import { Button } from "../../components/Button";
import { Info, Line, Panel } from "../../components/Panel";
import { Status } from "../../components/Status";
import type { Project, Session } from "../../domain/types";
import { go } from "../../state/navigation";
import { audit } from "../../state/operations";
import { db, save } from "../../state/workspace";
import { preview } from "./sessionActions";

export function SessionDetails({ p, s }: { p: Project; s: Session }) {
  const [draft, set] = useState("");
  const online = s.disconnected === undefined,
    active = ["Running", "Awaiting approval", "Applying", "Canceling"].includes(
      s.state,
    );
  const resume = (text: string) => {
    s.events = [...s.events, text, "Inspecting workspace…"].slice(-95);
    s.state = "Running";
    s.start = Date.now();
    audit(p, "Session resumed");
    set("");
  };
  return (
    <>
      <div className="actions">
        <Button onClick={() => go("development", p)}>Sessions</Button>
        <Button
          onClick={() => {
            if (online) s.disconnected = s.events.length;
            else delete s.disconnected;
            save(online ? "Client disconnected" : "History restored");
          }}
        >
          {online ? "Disconnect" : "Reconnect"}
        </Button>
        {active && online && (
          <Button
            disabled={s.state === "Canceling"}
            danger
            onClick={() => {
              s.state = "Canceling";
              audit(p, "Cancellation requested");
            }}
          >
            Cancel task
          </Button>
        )}
      </div>
      <div className="split">
        <Panel
          title="Codex"
          action={<Status value={online ? s.state : "Disconnected"} />}
        >
          {s.events.slice(0, s.disconnected).map((text, i) => (
            <Line
              key={i}
              title={text}
              icon={<code>{String(i + 1).padStart(2, "0")}</code>}
            />
          ))}
          {online && s.state === "Awaiting approval" && (
            <div className="actions pad">
              <Button
                onClick={() => {
                  s.state = "Canceled";
                  s.events.push("Change declined");
                  audit(p, "Change denied");
                }}
              >
                Deny
              </Button>
              <Button
                primary
                onClick={() => {
                  s.start = Date.now();
                  s.state = "Applying";
                  s.events.push("Approval received");
                  audit(p, "Change approved");
                }}
              >
                Approve change
              </Button>
            </div>
          )}
          {online && !active && (
            <div className="form">
              <textarea
                aria-label="Follow-up"
                placeholder="Send a follow-up"
                value={draft}
                onChange={(e) => set(e.target.value)}
              />
              <Button
                primary
                icon={Send}
                disabled={!draft.trim()}
                onClick={() => resume(draft)}
              >
                Resume
              </Button>
            </div>
          )}
        </Panel>
        <div className="stack">
          <Panel title="Workspace">
            <Info
              rows={{
                Project: p.name,
                Owner: db.email,
                Thread: s.thread,
                Cursor: s.disconnected ?? s.events.length,
                Location: "Ubuntu · Auckland",
              }}
            />
            <Line
              title="Files"
              sub={online ? s.changed.join(", ") || "No changes" : "Offline"}
              onClick={() => go("files", p)}
            />
            <Line title="Logs" onClick={() => go("logs", p)} />
          </Panel>
          <Panel title="Preview">
            {s.preview ? (
              <>
                <Line
                  title={"Private · :" + s.preview.port}
                  sub={
                    "Expires " +
                    new Date(s.preview.expires).toLocaleTimeString()
                  }
                  onClick={() => go("development", p, s.id, "preview")}
                />
                <div className="pad">
                  <Button
                    onClick={() => {
                      delete s.preview;
                      audit(p, "Preview stopped");
                    }}
                  >
                    Stop preview
                  </Button>
                </div>
              </>
            ) : (
              <Line
                title="Create private preview"
                onClick={() => preview(p, s)}
              />
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
