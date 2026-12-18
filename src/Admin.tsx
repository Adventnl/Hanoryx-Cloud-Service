import { useState } from "react";
import {
  RefreshCw,
  HardDrive,
  Check,
  Clock3,
  Activity,
  LogOut,
  RotateCw,
} from "lucide-react";
import { db, route, go, audit, notify, retry, save, busy } from "./store";
import { ago, filesystems } from "./model";
import {
  Head,
  Line,
  Button,
  Panel,
  List,
  Select,
  Info,
  show,
  confirmAction,
  Status,
  Tabs,
  Clipboard,
  inspect,
} from "./ui";
import { logout } from "./Identity";
import { projectSettings } from "./Projects";
import { Chart, Range } from "./Chart";
import { Inventory } from "./Runtime";

export function Operations() {
  const { p, detail } = route(),
    [filter, set] = useState("All states");
  const jobs = db.jobs.filter((j) => !p || j.pid === p.id);
  const j = jobs.find((j) => j.id === detail);
  if (j) {
    const project = db.projects.find((x) => x.id === j.pid);
    const pending = ["Running", "Canceling"].includes(j.status);
    const failed = [
      "Failed",
      "Partially applied",
      "Canceled",
      "Unknown",
    ].includes(j.status);
    return (
      <>
        <Head title={j.action} back={() => go("operations", p)}>
          {pending && (
            <Button
              danger
              disabled={j.status === "Canceling"}
              onClick={() => {
                j.status = "Canceling";
                save("Cancellation requested");
              }}
            >
              Cancel
            </Button>
          )}
          {project && !project.archived && failed && !j.remove && (
            <Button
              icon={RotateCw}
              primary
              disabled={busy(project)}
              onClick={() => {
                const err = retry(j, project);
                if (err) notify(err);
              }}
            >
              Retry
            </Button>
          )}
        </Head>
        <div className="split">
          <div className="stack">
            <Panel title="Progress" action={<Status value={j.status} />}>
              {j.steps.map((s, i) => (
                <Line
                  key={s}
                  title={s}
                  icon={
                    i < j.step ? (
                      <Check className="green" />
                    ) : i === j.step && pending ? (
                      <RefreshCw className="spin" />
                    ) : (
                      <Clock3 />
                    )
                  }
                  sub={i === j.step ? j.error : undefined}
                />
              ))}
            </Panel>
            {project && j.release && (
              <Panel>
                <Line
                  title="View deployment"
                  onClick={() => go("deployments", project, j.release)}
                />
              </Panel>
            )}
            {project && j.feature && (
              <Button onClick={() => go("overview", project)}>
                Project overview
              </Button>
            )}
          </div>
          <Panel title="Operation details">
            <Info
              rows={{
                ID: (
                  <>
                    <code>op_{j.id}</code>
                    <Clipboard text={"op_" + j.id} />
                  </>
                ),
                Project: j.project,
                Actor: db.email,
                Started: new Date(j.at).toLocaleString(),
                Attempt: j.attempt,
                Request: "req_" + j.id,
                Target: j.release ? "rev_" + j.release : j.feature || j.project,
                Expected: j.remove
                  ? "Absent"
                  : j.feature || j.release
                    ? "Ready"
                    : "Completed",
                Observed: j.status,
              }}
            />
          </Panel>
        </div>
      </>
    );
  }
  return (
    <>
      <Head title="Operations" />
      <Panel>
        <List
          rows={jobs.filter(
            (j) => filter === "All states" || filter === j.status,
          )}
          placeholder="Search operations, requests or projects"
          filters={
            <Select
              value={filter}
              change={set}
              label="Operation state"
              items={[
                "All states",
                "Running",
                "Ready",
                "Failed",
                "Canceled",
                "Partially applied",
                "Unknown",
                "Completed",
              ]}
            />
          }
          search={(j) => j.project + j.action + "op_" + j.id + "req_" + j.id}
          empty="No operations"
        >
          {(j) => (
            <Line
              key={j.id}
              title={j.action}
              icon={<Activity />}
              sub={j.project + " · op_" + j.id}
              onClick={() => go("operations", p, j.id)}
            >
              <Status value={j.status} />
              <span className="dim optional">{ago(j.at)}</span>
            </Line>
          )}
        </List>
      </Panel>
    </>
  );
}
export function Metrics() {
  const { p, projects } = route(),
    [range, set] = useState(1);
  return (
    <>
      <Head title="Metrics">
        <Range value={range} onChange={set} />
      </Head>
      <Chart
        range={range}
        scope={p ? (p.logo + 2) * 0.05 : 1}
        empty={!projects.some((p) => p.apps.length)}
      />
      <Panel title="Processes">
        {projects.flatMap((p) =>
          p.apps.map((a) => (
            <Line
              key={a.id}
              title={a.name}
              sub={p.name + " · " + a.type}
              onClick={() => go("applications", p, a.id)}
            >
              {a.state === "Running" && !a.type.startsWith("Workers")
                ? "2.4% CPU · 128 MB"
                : "Unavailable"}
            </Line>
          )),
        )}
      </Panel>
    </>
  );
}
export function Host() {
  const [tab, set] = useState("Resources");
  const stale = db.staleSince > 0;
  return (
    <>
      <Head title="hanoryx-server">
        <Status value="Online" />
      </Head>
      <Tabs
        items={["Resources", "Services", "Recovery", "Installation"]}
        value={tab}
        change={set}
      />
      {tab === "Resources" && (
        <>
          <div className="split">
            <Panel title="Host">
              <Info
                rows={{
                  System: "Ubuntu 24.04 LTS",
                  Location: "Auckland, NZ",
                  Processor: "Intel Core i7-8086K",
                  CPU: "24.8% · 6 cores",
                  Memory: "6.42 GB / 16 GB",
                  Uptime: "32 days, 4 hours",
                }}
              />
            </Panel>
            <Panel
              title="Capacity"
              action={<Button onClick={limits}>Edit limits</Button>}
            >
              <Info
                rows={{
                  "Parallel builds": db.limits.builds,
                  "Codex sessions": db.limits.sessions,
                  "Disk threshold": db.limits.disk + "%",
                  Connections: "24 / 100",
                  "Peak build memory": "1.8 GB",
                  "Disk I/O": "14.2 MB/s",
                }}
              />
            </Panel>
          </div>
          <Panel title="Filesystems">
            {filesystems.map(([mount, total, free, percent, type]) => (
              <div className="disk" key={mount}>
                <Line
                  title={mount + " · " + type}
                  icon={<HardDrive />}
                  sub={
                    "ext4 · " +
                    free +
                    " free of " +
                    total +
                    " · Health unavailable"
                  }
                >
                  {Number(percent) >= db.limits.disk ? (
                    <Status value="Needs attention" />
                  ) : (
                    percent + "%"
                  )}
                </Line>
                <progress max={100} value={percent} />
              </div>
            ))}
          </Panel>
          <Panel
            title="Providers"
            action={
              <Button
                icon={RefreshCw}
                onClick={() => {
                  db.staleSince = 0;
                  audit(undefined, "Provider status refreshed");
                }}
              >
                Refresh
              </Button>
            }
          >
            {["Ubuntu", "GitHub", "Cloudflare", "Tailscale"].map((name) => (
              <Line
                title={name}
                key={name}
                onClick={() =>
                  inspect(name, {
                    Status: stale ? "Stale" : "Connected",
                    Observed: new Date(
                      db.staleSince || Date.now(),
                    ).toLocaleString(),
                    Access:
                      name === "GitHub" ? "Selected repositories" : "Owner",
                  })
                }
              >
                <Status value={stale ? "Unknown" : "Connected"} />
              </Line>
            ))}
          </Panel>
        </>
      )}
      {tab === "Services" && (
        <>
          <Inventory />
          <Panel>
            <Line title="Managed services" onClick={() => go("applications")} />
          </Panel>
        </>
      )}
      {tab === "Recovery" && (
        <Panel title="PostgreSQL">
          <Info
            rows={{
              Cluster: "hc-main · 16",
              Snapshot: "Local · /data/recovery",
              Coverage: "Databases, roles, grants and Auth metadata",
              Separate: "Objects, configuration and keys",
              "Off-host copy": "Unavailable",
              "Restore check": db.jobs.find(
                (j) => j.action === "Disposable restore checked",
              )
                ? "Passed · " +
                  ago(
                    db.jobs.find(
                      (j) => j.action === "Disposable restore checked",
                    )!.at,
                  )
                : "Pending",
            }}
          />
          <Line
            title="Disposable restore"
            sub="Validate roles, queries and object references in a temporary cluster."
          >
            <Button
              onClick={() =>
                confirmAction(
                  "Check recovery?",
                  "Use a temporary copy of the local snapshot.",
                  () => audit(undefined, "Disposable restore checked"),
                  "Run check",
                  false,
                )
              }
            >
              Run check
            </Button>
          </Line>
        </Panel>
      )}
      {tab === "Installation" && (
        <Panel title="Control plane">
          <Line title="Initialize" sub="Review changes before installation.">
            <Button onClick={initialize}>Dry run</Button>
          </Line>
          <Line
            title="Restart management"
            sub="Keep applications running and reconcile jobs."
          >
            <Button
              onClick={() =>
                confirmAction(
                  "Restart control plane?",
                  "Workloads continue independently.",
                  () => {
                    audit(undefined, "Control plane restarted");
                    location.reload();
                  },
                  "Restart",
                )
              }
            >
              Restart
            </Button>
          </Line>
          <Line title="Host reboot" sub="Interrupt active coding processes.">
            <Button
              onClick={() =>
                confirmAction(
                  "Simulate host reboot?",
                  "Active sessions will need to resume from history.",
                  () => {
                    for (const p of db.projects)
                      for (const s of p.sessions)
                        if (
                          ["Running", "Applying", "Awaiting approval"].includes(
                            s.state,
                          )
                        ) {
                          s.state = "Interrupted";
                          s.events.push("Host restarted. Process interrupted.");
                        }
                    audit(undefined, "Host rebooted");
                  },
                  "Reboot",
                )
              }
            >
              Reboot
            </Button>
          </Line>
        </Panel>
      )}
    </>
  );
}
function limits() {
  show({
    title: "Resource limits",
    fields: [
      {
        label: "Parallel builds",
        type: "number",
        min: 1,
        max: 6,
        value: String(db.limits.builds),
      },
      {
        label: "Sessions",
        type: "number",
        min: 1,
        max: 8,
        value: String(db.limits.sessions),
      },
      {
        label: "Disk warning (%)",
        type: "number",
        min: 10,
        max: 99,
        value: String(db.limits.disk),
      },
    ],
    run: (v) => {
      db.limits = {
        disk: +v["Disk warning (%)"],
        sessions: +v.Sessions,
        builds: +v["Parallel builds"],
      };
      audit(undefined, "Limits updated");
    },
  });
}
function initialize() {
  show({
    title: "Installation plan",
    body: (
      <Info
        rows={{
          Host: "hanoryx-server",
          Architecture: "amd64",
          Ports: "Available",
          Packages: "Control plane · Static dashboard",
          Preserve: "Owner, existing services, proxy, disks and project data",
          Access: "Private · Tailscale",
        }}
      />
    ),
    submit: "Apply plan",
    run: () => audit(undefined, "Installation verified"),
  });
}
export function Settings() {
  const { p } = route();
  if (p)
    return (
      <>
        <Head title={p.name + " settings"} back={() => go("overview", p)} />
        {projectSettings(p)}
      </>
    );
  return (
    <>
      <Head title="Settings" />
      <Panel title="Owner account">
        <Line title={db.display} sub={db.email}>
          <Button
            onClick={() =>
              show({
                title: "Edit profile",
                fields: [
                  { label: "Name", value: db.display },
                  { label: "Email", value: db.email, type: "email" },
                ],
                run: (v) => {
                  if (!v.Name.trim()) return "Enter a name.";
                  db.display = v.Name;
                  db.email = v.Email;
                  audit(undefined, "Profile updated");
                },
              })
            }
          >
            Edit
          </Button>
        </Line>
        <Line title="Management session" sub="Private · Owner only">
          <Button icon={LogOut} onClick={() => logout()}>
            Sign out
          </Button>
        </Line>
      </Panel>
      <Panel title="Platform">
        <Line
          title="Host settings"
          sub="Resources, recovery and installation"
          onClick={() => go("host")}
        />
        <Line title="Resource limits" onClick={limits} />
      </Panel>
      <Panel title="Simulation">
        <Line title="Next provisioning or deployment" sub="Applies once">
          <Select
            label="Next outcome"
            value={db.failure}
            change={(v) => {
              db.failure = v;
              save();
            }}
            items={[
              "None",
              "Build failed",
              "Missing credentials",
              "Provider timeout",
              "Health check failed",
              "Disk pressure",
            ]}
          />
        </Line>
        <Line
          title="Provider status"
          sub={
            db.staleSince ? "Last sample · " + ago(db.staleSince) : "Current"
          }
        >
          <Button
            onClick={() => {
              db.staleSince = db.staleSince ? 0 : Date.now() - 2400000;
              save();
            }}
          >
            {db.staleSince ? "Restore feed" : "Pause feed"}
          </Button>
        </Line>
        <Line title="Session expiry">
          <Button onClick={() => logout(true)}>Expire session</Button>
        </Line>
        <Line
          title="Initial owner setup"
          sub="Preview setup with a new owner profile."
        >
          <Button
            onClick={() =>
              confirmAction(
                "Start owner setup?",
                "The current demo profile will be replaced after setup.",
                () => {
                  db.installed = false;
                  save();
                  sessionStorage.setItem("hc-owner", "0");
                  go("setup");
                },
                "Continue",
                false,
              )
            }
          >
            Start setup
          </Button>
        </Line>
      </Panel>
    </>
  );
}
