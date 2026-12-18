import { useRef, useState } from "react";
import {
  FileText,
  Folder,
  Download,
  Upload,
  Plus,
  Trash2,
  KeyRound,
  Link2,
  Terminal,
  Send,
  Lock,
} from "lucide-react";
import {
  id,
  ago,
  file,
  type Project,
  type Session,
  type CloudFile,
} from "./model";
import { db, route, go, audit, notify, save } from "./store";
import {
  Panel,
  Head,
  Line,
  List,
  Button,
  show,
  Info,
  Status,
  Empty,
  confirmAction,
  Clipboard,
  chooseProject,
} from "./ui";
function safe(name: string) {
  return name
    .split("/")
    .every(
      (x) => !!x && x !== "." && x !== ".." && /^[a-zA-Z0-9_. -]+$/.test(x),
    );
}
function download(f: CloudFile) {
  const a = document.createElement("a");
  a.href = f.type
    ? f.body
    : URL.createObjectURL(new Blob([f.body], { type: "text/plain" }));
  a.download = f.name.split("/").pop()!;
  a.click();
  if (!f.type) window.setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function signed(p: Project, bucket: string, f: CloudFile) {
  const token = id();
  sessionStorage.setItem(
    "link-" + token,
    JSON.stringify({
      pid: p.id,
      bucket,
      file: f.name,
      modified: f.modified,
      expires: Date.now() + 300000,
    }),
  );
  const link =
    location.href.split("#")[0] +
    "#/" +
    p.id +
    "/storage/" +
    bucket +
    "/" +
    token;
  show({
    title: "Signed link",
    body: (
      <>
        <p>Expires in 5 minutes in this session.</p>
        <code>{link}</code>
        <div className="actions">
          <Clipboard text={link} />
          <Button onClick={() => go("storage", p, bucket, token)}>
            Open link
          </Button>
        </div>
      </>
    ),
  });
}
export function Files({
  p,
  bucket,
}: {
  p: Project;
  bucket?: Project["buckets"][number];
}) {
  const files = bucket ? bucket.files : p.files,
    input = useRef<HTMLInputElement>(null);
  function add(f: CloudFile) {
    if (!safe(f.name) || files.some((x) => x.name === f.name))
      return "Invalid or duplicate path.";
    if (f.size > 262144) return "Choose a file under 256 KB.";
    files.unshift(f);
    audit(p, "File added · " + f.name);
  }
  return (
    <Panel
      title={bucket?.name || "/workspace/" + p.id}
      action={
        <div className="actions">
          <input
            ref={input}
            hidden
            type="file"
            onChange={async (e) => {
              const source = e.target.files?.[0];
              e.target.value = "";
              if (!source) return;
              if (source.size > 262144)
                return notify("Choose a file under 256 KB.");
              if (
                source.type.startsWith("text/") ||
                source.name.endsWith(".json")
              ) {
                const error = add(file(source.name, await source.text()));
                if (error) notify(error);
              } else {
                const reader = new FileReader();
                reader.onload = () => {
                  const error = add({
                    name: source.name,
                    size: source.size,
                    type: source.type || "binary",
                    modified: Date.now(),
                    body: String(reader.result),
                  });
                  if (error) notify(error);
                };
                reader.onerror = () => notify("Could not read this file.");
                reader.readAsDataURL(source);
              }
            }}
          />
          <Button icon={Upload} onClick={() => input.current?.click()}>
            Upload
          </Button>
          <Button
            icon={Plus}
            primary
            onClick={() =>
              show({
                title: "New file",
                fields: [
                  { label: "Path", placeholder: "notes/readme.md" },
                  { label: "Contents", type: "textarea", optional: true },
                ],
                submit: "Create file",
                run: (v) => add(file(v.Path, v.Contents)),
              })
            }
          >
            New file
          </Button>
        </div>
      }
    >
      <List
        rows={files}
        search={(f) => f.name}
        placeholder="Search files"
        empty="No files"
      >
        {(f) => (
          <Line
            key={f.name}
            icon={<FileText />}
            title={
              <button
                className="link"
                onClick={() =>
                  show({
                    title: f.name,
                    wide: true,
                    ...(f.type
                      ? {
                          body: (
                            <Info
                              rows={{
                                Type: f.type,
                                Bytes: f.size,
                                Updated: ago(f.modified),
                              }}
                            />
                          ),
                        }
                      : {
                          fields: [
                            {
                              label: "Contents",
                              type: "textarea",
                              value: f.body,
                              optional: true,
                            },
                          ],
                          run: (v) => {
                            Object.assign(f, file(f.name, v.Contents));
                            audit(p, "File saved");
                          },
                        }),
                  })
                }
              >
                {f.name}
              </button>
            }
            sub={f.size + " B · " + ago(f.modified)}
          >
            {bucket && (
              <Button
                icon={Link2}
                aria-label="Create signed link"
                title="Signed link"
                onClick={() => signed(p, bucket.name, f)}
              />
            )}
            <Button
              icon={Download}
              aria-label="Download"
              title="Download"
              onClick={() => download(f)}
            />
            <Button
              className="ghost"
              icon={Trash2}
              aria-label="Delete file"
              onClick={() =>
                confirmAction(
                  "Delete file?",
                  f.name,
                  () => {
                    files.splice(files.indexOf(f), 1);
                    audit(p, "File deleted");
                  },
                  "Delete",
                )
              }
            />
          </Line>
        )}
      </List>
    </Panel>
  );
}
export function Storage({ p }: { p: Project }) {
  const { detail, tab } = route(),
    b = p.buckets.find((x) => x.name === detail);
  if (tab) {
    const access = () => {
      const r = JSON.parse(sessionStorage.getItem("link-" + tab) || "null");
      if (r?.pid === p.id && r.bucket === detail && r.expires > Date.now())
        return b?.files.find(
          (f) => f.name === r.file && f.modified === r.modified,
        );
    };
    const f = access();
    return (
      <Empty title={f?.name || "Link expired or unavailable"}>
        {f && (
          <Button
            onClick={() => (access() ? download(f) : notify("Link expired"))}
          >
            Download
          </Button>
        )}
        <Button onClick={() => go("storage", p)}>All buckets</Button>
      </Empty>
    );
  }
  if (b)
    return (
      <>
        <div className="actions">
          <Button onClick={() => go("storage", p)}>All buckets</Button>
          <Button
            onClick={() =>
              confirmAction(
                "Change bucket access?",
                b.public
                  ? "Remove public access?"
                  : "Publish all files in this bucket?",
                () => {
                  b.public = !b.public;
                  audit(p, "Bucket access updated");
                },
                b.public ? "Make private" : "Make public",
              )
            }
          >
            {b.public ? "Make private" : "Make public"}
          </Button>
          <Button
            danger
            onClick={() =>
              confirmAction(
                "Delete bucket?",
                b.name + " · " + b.files.length + " objects will be deleted.",
                () => {
                  p.buckets = p.buckets.filter((x) => x !== b);
                  audit(p, "Bucket deleted");
                  go("storage", p);
                },
                "Delete",
              )
            }
          >
            Delete bucket
          </Button>
        </div>
        <Files p={p} bucket={b} />
      </>
    );
  return (
    <Panel
      title="Buckets"
      action={
        <Button
          icon={Plus}
          primary
          onClick={() =>
            show({
              title: "New bucket",
              fields: [{ label: "Name", pattern: "[a-z][a-z0-9\\-]{1,39}" }],
              body: "Private by default · HDD · Auckland",
              submit: "Create bucket",
              run: (v) => {
                if (p.buckets.some((x) => x.name === v.Name))
                  return "Name already in use.";
                p.buckets.push({ name: v.Name, public: false, files: [] });
                audit(p, "Bucket created");
                go("storage", p, v.Name);
              },
            })
          }
        >
          New bucket
        </Button>
      }
    >
      <Line
        title={"/data/objects/" + p.id}
        sub={"hc_" + p.id + " · Project JWT · /storage/v1"}
      />
      {p.buckets.map((b) => (
        <Line
          title={b.name}
          icon={<Folder />}
          sub={b.files.length + " objects"}
          key={b.name}
          onClick={() => go("storage", p, b.name)}
        >
          <Status value={b.public ? "Public" : "Private"} />
        </Line>
      ))}
    </Panel>
  );
}
function secret(p: Project, old?: Project["secrets"][number]) {
  show({
    title: old ? "Rotate secret" : "New secret",
    fields: [
      {
        label: "Name",
        value: old?.name,
        readonly: !!old,
        pattern: "[A-Z_][A-Z0-9_]*",
        placeholder: "SERVICE_KEY",
      },
      {
        label: "Value",
        type: "password",
        pattern: ".{4,}",
        hint: "Use a sample value of at least four characters.",
      },
    ],
    body: old
      ? "Update the provider credential and restart clients holding earlier copies."
      : p.name + " · No runtime access by default",
    submit: old ? "Rotate" : "Create secret",
    run: (v) => {
      if (!old && p.secrets.some((x) => x.name === v.Name))
        return "Name already in use.";
      if (!v.Value.trim()) return "Enter a value.";
      if (old) {
        old.version++;
        old.at = Date.now();
      } else
        p.secrets.unshift({
          name: v.Name,
          version: 1,
          at: Date.now(),
          targets: [],
        });
      audit(p, (old ? "Rotated " : "Created ") + v.Name);
      go("secrets", p, v.Name);
    },
  });
}
export function Secrets() {
  const { p, projects, detail } = route(),
    s = p?.secrets.find((x) => x.name === detail);
  if (p && s)
    return (
      <>
        <Head title={s.name} back={() => go("secrets", p)}>
          <Button icon={KeyRound} onClick={() => secret(p, s)}>
            Rotate
          </Button>
          <Button
            danger
            onClick={() =>
              confirmAction(
                "Delete secret?",
                "Revoke the provider key separately. Running processes may retain a copy.",
                () => {
                  p.secrets = p.secrets.filter((x) => x !== s);
                  audit(p, "Deleted " + s.name);
                  go("secrets", p);
                },
                "Delete",
              )
            }
          >
            Delete
          </Button>
        </Head>
        <Panel title="Secret details">
          <Info
            rows={{
              Scope: p.name,
              Value: "••••••••••••",
              Version: "v" + s.version,
              Updated: ago(s.at),
              Owner: db.email,
            }}
          />
        </Panel>
        <Panel title="Runtime access">
          {p.apps.map((a) => {
            const active = s.targets.includes(a.id),
              allowed =
                a.type !== "Workers Static Assets" && a.ownership === "Owned";
            return (
              <Line
                key={a.id}
                title={a.name}
                sub={
                  allowed
                    ? active
                      ? "Direct · v" + s.version
                      : "No access"
                    : "Runtime ineligible"
                }
              >
                <Button
                  disabled={!allowed}
                  onClick={() =>
                    confirmAction(
                      active ? "Revoke access?" : "Distribute secret?",
                      active
                        ? "Rotate provider credentials to invalidate existing copies."
                        : s.name + " → " + a.name,
                      () => {
                        s.targets = active
                          ? s.targets.filter((x) => x !== a.id)
                          : [...s.targets, a.id];
                        audit(
                          p,
                          (active ? "Revoked " : "Distributed ") +
                            s.name +
                            " · " +
                            a.name,
                        );
                      },
                      active ? "Revoke" : "Authorize",
                      active,
                    )
                  }
                >
                  {active ? "Revoke" : "Authorize"}
                </Button>
              </Line>
            );
          })}
          {!p.apps.length && (
            <Line
              title="Add an application"
              onClick={() => go("applications", p)}
            />
          )}
        </Panel>
      </>
    );
  return (
    <>
      <Head title="Secrets">
        <Button
          icon={Plus}
          primary
          onClick={() => chooseProject((x) => secret(x))}
        >
          New secret
        </Button>
      </Head>
      <Panel>
        <List
          rows={projects.flatMap((p) => p.secrets.map((s) => ({ p, s })))}
          search={({ p, s }) => p.name + s.name}
          placeholder="Search secrets"
          empty="No secrets"
        >
          {({ p, s }) => (
            <Line
              key={p.id + s.name}
              title={s.name}
              icon={<KeyRound />}
              sub={p.name + " · v" + s.version + " · " + ago(s.at)}
              onClick={() => go("secrets", p, s.name)}
            >
              {s.targets.length} runtimes
            </Line>
          )}
        </List>
      </Panel>
    </>
  );
}
function createSession(p: Project) {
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
function preview(p: Project, s: Session) {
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
export function Development({ p }: { p: Project }) {
  const { detail, tab } = route(),
    s = p.sessions.find((s) => s.id === detail);
  const [draft, set] = useState("");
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
  if (tab === "preview")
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
