import { show } from "../../components/dialogs/dialogState";
import { Info } from "../../components/Panel";
import type { Project, Session } from "../../domain/types";
import { id } from "../../domain/values";
import { go } from "../../state/navigation";
import { audit } from "../../state/operations";
import { db } from "../../state/workspace";

export function createSession(p: Project) {
  show({
    title: "New Codex session",
    fields: [
      {
        label: "Task",
        type: "textarea",
        placeholder: "What should Codex work on?",
      },
    ],
    body: (
      <Info
        rows={{
          Workspace: "/workspace/" + p.id,
          Runtime: "Ubuntu · restricted user",
          Account: "ChatGPT · subscription",
          Retention: "Last 100 events",
        }}
      />
    ),
    submit: "Start session",
    run: (v) => {
      if (!v.Task.trim()) return "Enter a task.";
      if (
        db.projects
          .flatMap((x) => x.sessions)
          .filter((s) => ["Running", "Applying"].includes(s.state)).length >=
        db.limits.sessions
      )
        return "Session limit reached.";
      const s: Session = {
        id: id(),
        thread: id(),
        title: v.Task.slice(0, 65),
        events: [v.Task, "Inspecting workspace…"],
        start: Date.now(),
        state: "Running",
        changed: [],
      };
      p.sessions.unshift(s);
      audit(p, "Session started");
      go("development", p, s.id);
    },
  });
}

export function preview(p: Project, s: Session) {
  show({
    title: "Private preview",
    fields: [
      { label: "Process", options: ["Vite · 5173", "Dev server · 3000"] },
      {
        label: "Duration",
        options: ["15 minutes", "30 minutes", "60 minutes"],
      },
    ],
    body: "Tailnet only · Owner access · WebSockets",
    submit: "Create preview",
    run: (v) => {
      const port = v.Process.includes("5173") ? 5173 : 3000;
      if (
        p.sessions.some((x) => x.preview?.port === port) ||
        p.apps.some((a) => a.port === port)
      )
        return "Port in use. Choose another process.";
      s.preview = { port, expires: Date.now() + parseInt(v.Duration) * 60000 };
      audit(p, "Preview created");
    },
  });
}
