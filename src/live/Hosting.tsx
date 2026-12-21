import { useEffect, useState, useRef } from "react";
import { request } from "../api/client";
import { Button } from "../components/Button";
import { Line, Panel } from "../components/Panel";
import { expireSession } from "../state/ownerSession";

type App = {
  name?: string;
  state: string;
  version: string;
  candidate?: string;
  deployed?: string;
  started: string;
  restarts: number;
  port?: string;
  imap?: boolean;
  smtp?: boolean;
  memory?: string;
  bytes: number;
  files?: number;
  writable?: number;
};

function size(bytes: number) {
  return bytes < 1024
    ? bytes + " B"
    : bytes < 1048576
      ? (bytes / 1024).toFixed(1) + " KiB"
      : (bytes / 1048576).toFixed(1) + " MiB";
}

export function Hosting({ id }: { id: string }) {
  const [app, setApp] = useState<App>();
  const [image, setImage] = useState("");
  const [port, setPort] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const lock = useRef(false);
  const candidate = useRef<string | undefined>(undefined);
  async function run(action = "hosting", params: Record<string, unknown> = {}) {
    if (lock.current) return;
    lock.current = true;
    setBusy(action);
    try {
      const { data } = await request<{ data: App }>(
        "/projects/" + id + "/backend",
        {
          method: "POST",
          headers: { "idempotency-key": crypto.randomUUID() },
          body: JSON.stringify({ action, ...params }),
        },
      );
      if (action === "check_update" || action === "install_app")
        candidate.current = data.candidate;
      setApp({ ...data, candidate: candidate.current });
      if (action !== "hosting") setError("");
    } catch (e) {
      if (!expireSession(e))
        setError(e instanceof Error ? e.message : "Hosting unavailable");
    } finally {
      lock.current = false;
      setBusy("");
    }
  }
  useEffect(() => {
    void run();
    const timer = setInterval(() => {
      if (!document.hidden) void run();
    }, 30000);
    return () => clearInterval(timer);
  }, [id]);
  const mail = app?.imap !== undefined;
  const running = ["active", "running"].includes(app?.state ?? "");
  return (
    <Panel
      title={mail ? "Proton Mail Bridge" : "Application"}
      className="live-backend hosting"
      action={
        <Button
          disabled={!!busy}
          onClick={() => {
            setError("");
            void run();
          }}
        >
          Refresh
        </Button>
      }
    >
      {error && <p role="alert">{error}</p>}
      {busy && busy !== "hosting" && <p role="status">Working…</p>}
      {app?.name && (
        <>
          <Line
            title={mail ? "Package " + app.version : app.name}
            sub={mail ? "Managed systemd service" : "Image " + app.version}
          >
            {app.state}
          </Line>
          {app.deployed && (
            <Line
              title="Deployed"
              sub={new Date(app.deployed).toLocaleString()}
            />
          )}
          <Line
            title={running ? "Started" : "Last start"}
            sub={app.started || "Unavailable"}
          >
            {app.restarts} restarts
          </Line>
          <Line
            title={mail ? "Bridge directory" : "Persistent data · /data"}
            sub={
              mail
                ? app.files + " files"
                : app.writable != null
                  ? size(app.writable) + " writable layer"
                  : undefined
            }
          >
            {size(app.bytes)}
          </Line>
          {mail && (
            <>
              {Number.isFinite(Number(app.memory)) && (
                <Line title="Memory">{size(Number(app.memory))}</Line>
              )}
              <Line title="IMAP" sub="127.0.0.1 · 1143">
                {app.imap ? "Ready" : "Unavailable"}
              </Line>
              <Line title="SMTP" sub="127.0.0.1 · 1025">
                {app.smtp ? "Ready" : "Unavailable"}
              </Line>
              <p>
                Keep the Tailscale tunnel open. Use STARTTLS and your Bridge
                credentials.
              </p>
            </>
          )}
          {app.port && (
            <Line
              title={"127.0.0.1:" + app.port}
              sub={"scripts/hx connect " + app.port}
            />
          )}
          {app.candidate && (
            <Line
              title={
                app.version === app.candidate
                  ? "Matches " +
                    (mail ? "local package index" : "registry image")
                  : "Different version available"
              }
              sub={app.candidate}
            />
          )}
          <div className="actions">
            <Button disabled={!!busy} onClick={() => run("check_update")}>
              Check version
            </Button>
            {(running ? ["restart", "stop"] : ["start"]).map((command) => (
              <Button
                key={command}
                disabled={!!busy}
                onClick={() => {
                  if (
                    command === "start" ||
                    confirm(
                      command +
                        " " +
                        app.name +
                        "? Active connections will close.",
                    )
                  )
                    void run("control_app", { command });
                }}
              >
                {command[0].toUpperCase() + command.slice(1)}
              </Button>
            ))}
          </div>
        </>
      )}
      {app && !mail && (
        <details open={!app.name}>
          <summary>
            {app.name ? "Replace application" : "Deploy a container"}
          </summary>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              if (
                !app.name ||
                confirm("Replace this container? Only /data persists.")
              )
                void run("install_app", { image, port: Number(port) });
            }}
          >
            <label>
              Public image with tag or digest
              <input
                required
                value={image}
                onChange={(e) => setImage(e.target.value)}
                placeholder="ghcr.io/owner/app:v1"
              />
            </label>
            <label>
              Container TCP port · leave blank for workers
              <input
                type="number"
                min="1"
                max="65535"
                value={port}
                onChange={(e) => setPort(e.target.value)}
              />
            </label>
            <small>
              Use trusted images from GitHub Container Registry or Docker Hub.
              Mount persistent files at /data.
            </small>
            <Button type="submit" primary disabled={!!busy}>
              Deploy
            </Button>
          </form>
        </details>
      )}
    </Panel>
  );
}
