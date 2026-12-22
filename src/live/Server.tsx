import { useState, useEffect } from "react";
import { Head } from "../components/Head";
import { Button } from "../components/Button";
import { Panel, Line } from "../components/Panel";
import { go, route } from "../state/navigation";
import { expireSession } from "../state/ownerSession";
import { call } from "./workload";
type Inventory = {
  hostname: string;
  arch: string;
  cpu: number;
  kernel: string;
  os: string;
  memory: string;
  podman: string;
  disks: string;
  interfaces: string;
  observed: number;
  identity: boolean;
  matches: boolean;
  registration?: { id: string; cordoned: boolean; enrolled: number };
  ticket?: { nonce: string; expires: number };
};
const views = [
  "Inventory",
  "Enrollment",
  "Hardware",
  "Network interfaces",
  "Disks",
  "Maintenance",
];
export function Server() {
  const { projects, detail } = route();
  const p = projects[0];
  const view = views.find((v) => v === detail) || views[0];
  const [data, setData] = useState<Inventory>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(action = "inventory", params = {}) {
    if (!p || busy) return;
    setBusy(true);
    setError("");
    try {
      setData(await call<Inventory>(p, action, params));
    } catch (e) {
      if (!expireSession(e))
        setError(e instanceof Error ? e.message : "Host unavailable.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void run();
  }, []);
  const host = data?.registration;
  return (
    <>
      <Head title="Server">
        <Button disabled={busy || !p} onClick={() => run()}>
          Refresh
        </Button>
      </Head>
      <nav className="hostTabs" aria-label="Server sections">
        {views.map((v) => (
          <button
            key={v}
            aria-current={v === view ? "page" : undefined}
            onClick={() => go("host", undefined, v)}
          >
            {v}
          </button>
        ))}
      </nav>
      {busy && <p role="status">Checking this installation…</p>}
      {error && <p role="alert">{error}</p>}
      {!p && (
        <Panel title="Create a project first">
          <Line
            title="Use an empty project for the installation’s operation history."
            onClick={() => go("projects")}
          />
        </Panel>
      )}
      {(!data || view === "Enrollment") && (
        <Panel title="Bootstrap the local runtime">
          <div className="setupBody">
            <p>
              Use the Ubuntu installation guide on the target server. Install
              the runtime as hx-runtime with rootless Podman and systemd user
              credentials. The console connects over trusted loopback using the
              installation credential.
            </p>
            <p>
              Only the runtime paired with this control service can enroll.
              Additional remote machines are unavailable.
            </p>
          </div>
        </Panel>
      )}
      {data && (
        <>
          <p>
            Observed {new Date(data.observed * 1000).toLocaleString()} ·{" "}
            {data.hostname || "Hostname unavailable"}
          </p>
          {!data.matches && (
            <p role="alert">Host identity changed. Placement blocked.</p>
          )}
          {view === "Inventory" && (
            <Panel title={host ? "Registered host" : "Connected runtime"}>
              <Line
                title={host?.id || "Not enrolled"}
                sub={data.os || "OS unavailable"}
                onClick={() => go("host", undefined, "Enrollment")}
              />
              <Line title="Kernel" sub={data.kernel || "Unavailable"} />
              <Line
                title="Podman"
                sub={data.podman || "Unavailable to runtime user"}
              />
              <Line
                title="Placement"
                sub={
                  host?.cordoned
                    ? "Cordoned"
                    : !data.matches
                      ? "Blocked"
                      : host
                        ? "Enabled"
                        : "Existing installation policy"
                }
              />
            </Panel>
          )}
          {view === "Enrollment" && (
            <Panel title="Machine identity">
              <Line
                title={
                  data.identity
                    ? "Machine identity detected"
                    : "Missing /etc/machine-id"
                }
                sub={
                  data.podman
                    ? "Podman " + data.podman
                    : "Rootless Podman required"
                }
              />
              {host ? (
                <Line
                  title={host.id}
                  sub={
                    "Enrolled " +
                    new Date(host.enrolled * 1000).toLocaleString()
                  }
                />
              ) : (
                <div className="setupBody">
                  {data.ticket ? (
                    <>
                      <p>
                        Bind this installation to {data.hostname} ({data.arch},{" "}
                        {data.os}) before{" "}
                        {new Date(
                          data.ticket.expires * 1000,
                        ).toLocaleTimeString()}
                        . A changed machine identity will block new deployments.
                      </p>
                      <Button
                        disabled={busy}
                        primary
                        onClick={() =>
                          run("enroll", { nonce: data.ticket?.nonce })
                        }
                      >
                        Confirm enrollment
                      </Button>
                    </>
                  ) : (
                    <Button
                      disabled={busy || !data.identity || !data.podman}
                      onClick={() => run("begin_enrollment")}
                    >
                      Review enrollment
                    </Button>
                  )}
                </div>
              )}
            </Panel>
          )}
          {view === "Hardware" && (
            <Panel title="Runtime capacity">
              <Line
                title={data.arch}
                sub={(data.cpu || "Unknown") + " CPUs available"}
              />
              <Line title="Memory" sub={data.memory || "Unavailable"} />
            </Panel>
          )}
          {(view === "Network interfaces" || view === "Disks") && (
            <Panel title={view}>
              <pre className="pad live-scroll">
                {(view === "Disks" ? data.disks : data.interfaces) ||
                  "No inventory available from this runtime."}
              </pre>
            </Panel>
          )}
          {view === "Maintenance" && (
            <Panel title="Placement">
              <div className="setupBody">
                <p>
                  Cordoning blocks new container installations, site publishing
                  and backend provisioning through this API. Existing processes,
                  independent CI subscriptions and lifecycle actions continue.
                </p>
                {host ? (
                  <Button
                    disabled={busy || !data.matches}
                    onClick={() =>
                      run("cordon", { host: host.id, enabled: !host.cordoned })
                    }
                  >
                    {host.cordoned ? "Resume placement" : "Cordon host"}
                  </Button>
                ) : (
                  <Button onClick={() => go("host", undefined, "Enrollment")}>
                    Enroll first
                  </Button>
                )}
              </div>
            </Panel>
          )}
        </>
      )}
    </>
  );
}
