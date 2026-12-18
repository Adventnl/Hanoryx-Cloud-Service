import { Lock } from "lucide-react";
import { Button } from "../../components/Button";
import { Empty, Panel } from "../../components/Panel";
import type { Project, Session } from "../../domain/types";
import { go } from "../../state/navigation";

export function SessionPreview({ p, s }: { p: Project; s: Session }) {
  return (
    <Panel
      title="Private preview"
      action={
        <Button onClick={() => go("development", p, s.id)}>
          Back to session
        </Button>
      }
    >
      {s.preview && s.preview.expires > Date.now() ? (
        <div className="preview">
          <Lock />
          {p.name} · localhost:{s.preview.port}
          <h1>{p.name}</h1>
          <p>
            {p.files
              .find((f) => f.name === "README.md")
              ?.body.split("\n")
              .slice(1)
              .join(" ")}
          </p>
          {s.changed.map((c) => (
            <pre key={c}>{p.files.find((f) => f.name === c)?.body}</pre>
          ))}
        </div>
      ) : (
        <Empty title="Preview expired" />
      )}
    </Panel>
  );
}
