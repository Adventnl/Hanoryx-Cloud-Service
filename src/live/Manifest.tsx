import { useState } from "react";
import { Button } from "../components/Button";
import { Panel } from "../components/Panel";
import type { Project } from "../domain/types";
import { expireSession } from "../state/ownerSession";
import { scoped, type App, type Plan, checkImage } from "./workload";
import registry from "./container-fields.json";

function manifest(app: App) {
  const cfg = app.config;
  const [port = 0, ...ports] = cfg?.ports || [];
  return {
    version: registry.version,
    image: app.name || "",
    port,
    config: {
      kind: cfg?.kind || "service",
      repository: cfg?.repository || "",
      mount: cfg?.mount || "/data",
      configMount: cfg?.configMount ?? null,
      chown: cfg?.chown ?? false,
      ports,
      udp: cfg?.udp || [],
      secrets: cfg?.secrets || [],
      ...Object.fromEntries(
        Object.entries(registry.fields).map(([key, f]) => [
          key,
          cfg?.[key as keyof typeof registry.fields] ?? f.default,
        ]),
      ),
    },
  };
}
export function Manifest({
  p,
  target,
  app,
  exit,
}: {
  p: Project;
  target: string;
  app: App;
  exit: () => void;
}) {
  const [text, setText] = useState(() =>
    JSON.stringify(manifest(app), null, 2),
  );
  const [plan, setPlan] = useState<Plan>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit() {
    setError("");
    setBusy(true);
    try {
      if (plan) {
        await scoped(p, target, "apply_app", { plan: plan.id });
        exit();
        return;
      }
      const parsed = JSON.parse(text);
      if (
        parsed?.version !== registry.version ||
        typeof parsed.image !== "string" ||
        !parsed.config ||
        typeof parsed.config !== "object"
      )
        throw Error(
          "Expected a version 1 container manifest with image and config.",
        );
      const allowed = manifest(app);
      for (const key of Object.keys(parsed))
        if (!Object.hasOwn(allowed, key))
          throw Error("Unsupported field · " + key);
      for (const key of Object.keys(parsed.config))
        if (!Object.hasOwn(allowed.config, key))
          throw Error("Unsupported config field · " + key);
      checkImage(parsed.image);
      setPlan(
        await scoped<Plan>(p, target, "plan_app", {
          image: parsed.image,
          port: parsed.port,
          config: { ...parsed.config, expected: app.id || "" },
        }),
      );
    } catch (e) {
      if (!expireSession(e))
        setError(e instanceof Error ? e.message : "Unable to plan release.");
    } finally {
      setBusy(false);
    }
  }
  if (app.config?.domain)
    return <p>This resource is controlled by continuous deployment.</p>;
  return (
    <Panel title="Container manifest">
      <div className="setupBody">
        <p>
          Copy or paste version 1 JSON. Use secret names only. The first TCP
          listener is port. Additional listeners go in config.ports. Tags
          resolve again during review.
        </p>
        <label>
          Manifest JSON
          <textarea
            rows={18}
            spellCheck={false}
            disabled={busy}
            value={text}
            onChange={(e) => {
              setPlan(undefined);
              setText(e.target.value);
            }}
          />
        </label>
        {plan && (
          <>
            <p>
              The reviewed image and secret versions are pinned for 15 minutes.
              Replacing a container closes connections and discards its writable
              layer. Named volumes are retained.
            </p>
            <pre className="live-scroll">{JSON.stringify(plan, null, 2)}</pre>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <Button primary disabled={busy} onClick={submit}>
          {busy ? "Working…" : plan ? "Apply release" : "Review manifest"}
        </Button>
      </div>
    </Panel>
  );
}
