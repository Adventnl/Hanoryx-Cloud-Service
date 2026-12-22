import { useState, useEffect, type FormEvent } from "react";
import {
  Box,
  Globe,
  Database,
  Workflow,
  GitBranch,
  ArrowRight,
  Check,
  Upload,
  FileCode,
} from "lucide-react";
import registry from "./container-fields.json";
import { Head } from "../components/Head";
import { Button } from "../components/Button";
import { Panel, Line } from "../components/Panel";
import { go } from "../state/navigation";
import { notify, render } from "../state/workspace";
import { expireSession } from "../state/ownerSession";
import type { Project } from "../domain/types";
import { siteFiles, type Site } from "./Website";
import {
  call,
  scoped,
  type Plan,
  checkImage,
  dependencies,
  names,
  order,
  privatePorts,
  repository,
  services,
  type App,
  type Kind,
  type Detection,
  type Service,
} from "./workload";

const choices = [
  ["web", Globe, "HTTP server with a private URL"],
  ["worker", Workflow, "Queue consumer or bot without inbound traffic"],
  ["site", FileCode, "HTML and text assets with password access"],
  ["service", Box, "A container with optional TCP ports"],
  ["backend", Database, "Database, accounts, REST or files without an app"],
] as const;
const descriptions = {
  database: "Shared server, isolated project database",
  auth: "Password accounts · requires PostgreSQL",
  rest: "PostgREST · requires PostgreSQL",
  storage: "Private buckets · requires authentication and PostgreSQL",
};
type Runtime = NonNullable<Project["runtime"]>;
export function Onboarding({
  p,
  app,
  site,
  runtime,
  mode,
  workload,
  onExit,
}: {
  p: Project;
  app: App;
  site: Site;
  runtime: Runtime;
  mode: string;
  workload?: string;
  onExit?: () => void;
}) {
  const leave = () => (onExit ? onExit() : go("overview", p));
  const [plan, setPlan] = useState<Plan>();
  const [udp, setUdp] = useState(app.config?.udp?.join(", ") || "");
  const [configMount, setConfigMount] = useState(app.config?.configMount || "");
  const edit = mode === "edit" && !!app.config;
  const [step, setStep] = useState(
    edit ? 2 : mode === "github" || mode === "site" ? 1 : 0,
  );
  const [kind, setKind] = useState<Kind>(
    edit ? app.config!.kind : mode === "site" ? "site" : "web",
  );
  const [source, setSource] = useState(
    mode === "site" ? "files" : edit ? "image" : "github",
  );
  const [url, setUrl] = useState(edit ? app.config!.repository : "");
  const [found, setFound] = useState<Detection>();
  const [image, setImage] = useState(edit ? app.name! : "");
  const [ports, setPorts] = useState(edit ? app.config!.ports.join(", ") : "");
  const [mount, setMount] = useState(edit ? app.config!.mount : "/data");
  const [limits, setLimits] = useState(() =>
    Object.fromEntries(
      Object.entries(registry.fields).map(([name, field]) => [
        name,
        edit
          ? (app.config?.[name as keyof typeof registry.fields] ??
            field.default)
          : field.default,
      ]),
    ),
  );
  const { memory, cpu } = limits;
  const [selected, setSelected] = useState<Service[]>([]);
  const [env, setEnv] = useState<string[]>(edit ? app.config!.secrets : []);
  const [files, setFiles] = useState<Record<string, string>>({});
  const [password, setPassword] = useState("");
  const [hasPassword, setHasPassword] = useState(!!site.secrets.SITE_PASSWORD);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [done, setDone] = useState<string[]>([]);
  const [existing, setExisting] = useState(runtime.services);
  const backend = kind === "backend",
    staticSite = kind === "site";
  const container = !backend && !staticSite;
  useEffect(() => {
    if (workload) return;
    const original = p.workload;
    if (step > 0) {
      p.workload = kind;
      render();
    }
    return () => {
      p.workload = original;
      render();
    };
  }, [p, kind, step]);
  const repo =
    source === "github"
      ? found?.repository
      : edit && image === app.name
        ? app.config?.repository
        : "";
  const required = dependencies(selected);
  const additions = required.filter((k) => !existing[k]);
  const available = Object.keys(site.secrets).filter(
    (key) => /^[A-Z_][A-Z0-9_]*$/.test(key) && key !== "SITE_PASSWORD",
  );
  const steps = ["Workload", "Source", "Configure", "Review"];
  const replacing = container && !!app.name;
  const bindings = env;
  function move(next: number) {
    setStep(next);
    setError("");
    window.scrollTo(0, 0);
  }
  function choose(next: Kind) {
    setKind(next);
    setFound(undefined);
    setSelected([]);
    setEnv([]);
    setFiles({});
    setPassword("");
    setUrl("");
    setMount("/data");
    setImage("");
    setPorts("");

    setSource(
      next === "site" ? "files" : next === "backend" ? "managed" : "github",
    );
    move(next === "backend" ? 2 : 1);
  }
  async function perform(task: string, fn: () => Promise<void>) {
    if (busy) return;
    setBusy(task);
    setError("");
    try {
      await fn();
    } catch (e) {
      if (!expireSession(e))
        setError(
          e instanceof Error
            ? e.message
            : "Check the project status and try again.",
        );
    } finally {
      setBusy("");
    }
  }
  async function inspect() {
    const result = await call<Detection>(p, "inspect_repo", {
      repository: repository(url),
      site: staticSite,
    });
    setFound(result);
    const next =
      workload && result.kind === "site"
        ? kind
        : staticSite
          ? "site"
          : result.kind === "site"
            ? "site"
            : kind === "web"
              ? result.kind
              : kind;
    setKind(next);

    setSelected([]);
    setEnv([]);
    setMount("/data");
    setPorts(result.port ? String(result.port) : "");
    setImage(result.image);
    setFiles(result.files ?? {});
    move(2);
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (step === 1)
      return perform("Reading source", async () => {
        if (source === "github") return inspect();
        if (container) {
          checkImage(image);
        }
        move(2);
      });
    if (step === 2)
      return perform("Checking configuration", async () => {
        if (container) {
          checkImage(image);
          if (bindings.length > 24) throw Error("Select up to 24 secrets.");
          const [port = 0, ...extra] = privatePorts(ports, kind);
          if (limits.probePath && !port)
            throw Error("HTTP readiness needs a private TCP port.");
          const datagrams =
            kind === "worker" ? [] : privatePorts(udp, "service");
          if (extra.length + Number(!!port) + datagrams.length > 10)
            throw Error("Choose up to ten listeners in total.");
          if (
            configMount &&
            (mount === configMount ||
              !/^(\/[a-zA-Z0-9_-]+){1,6}$/.test(configMount))
          )
            throw Error("Choose a separate absolute configuration path.");

          if (!/^(\/[a-zA-Z0-9_-]+){1,6}$/.test(mount) || mount.length > 160)
            throw Error("Enter a volume path such as /data or /var/lib/app.");
          setBusy("Resolving immutable image");
          setPlan(
            await scoped<Plan>(p, workload, "plan_app", {
              image,
              port,
              config: {
                kind,
                ...limits,
                mount,
                configMount: configMount || undefined,
                chown: app.config?.chown,
                ports: extra,
                udp: datagrams,
                repository: repo || "",
                expected: app.id || "",
                secrets: bindings,
              },
            }),
          );
        }
        if (backend && !required.length)
          throw Error("Choose at least one service.");
        if (staticSite) {
          if (!files["index.html"]?.trim())
            throw Error("Add an index.html file.");
          if (
            new Blob([JSON.stringify({ action: "deploy", files })]).size >
            2000000
          )
            throw Error("Encoded site exceeds 2 MB.");
          if (!hasPassword && !/^[!-~]{12,4096}$/.test(password))
            throw Error(
              "Use at least 12 printable ASCII characters without spaces.",
            );
        }
        move(3);
      });
    if (step !== 3) return;
    await perform("Applying configuration", async () => {
      for (const service of additions) {
        setBusy("Enabling " + services[service]);
        const status = await call<Runtime>(p, "enable", { service });
        setExisting(status.services);
        setDone((prev) => [...prev, services[service]]);
      }
      if (staticSite) {
        if (!hasPassword && password) {
          setBusy("Saving site password");
          await call<Site>(p, "set_secret", {
            name: "SITE_PASSWORD",
            value: password,
          });
          setHasPassword(true);
          setPassword("");
          setDone((prev) => [...prev, "Site password"]);
        }
        setBusy("Deploying files");
        await call(p, "deploy", { files });
      } else if (container) {
        if (!plan) throw Error("Review the configuration again.");
        setBusy("Starting the reviewed image");
        await scoped(p, workload, "apply_app", { plan: plan.id });
      }
      leave();
      notify(
        backend
          ? "Services configured"
          : staticSite
            ? "Private site deployed"
            : "Container started",
      );
    });
  }
  const upload = (list: File[]) =>
    perform("Reading files", async () => setFiles(await siteFiles(list)));
  const portList = step === 3 && container ? privatePorts(ports, kind) : [];
  return (
    <>
      <Head title={edit ? "Edit deployment" : "New application"}>
        <Button disabled={!!busy} onClick={leave}>
          Cancel
        </Button>
      </Head>
      <div className="onboard">
        <ol className="setupSteps">
          {steps.map((name, i) => (
            <li key={name} aria-current={step === i ? "step" : undefined}>
              <button
                type="button"
                disabled={i >= step || !!busy || (backend && i === 1)}
                onClick={() => move(i)}
              >
                <span>{i < step ? <Check size={15} /> : i + 1}</span>
                {name}
              </button>
            </li>
          ))}
        </ol>
        <Panel
          title={
            [
              "What do you want to host?",
              "Choose a source",
              "Configure " + names[kind],
              "Review deployment",
            ][step]
          }
          action={<small>{p.name}</small>}
        >
          <form onSubmit={submit}>
            <fieldset disabled={!!busy} className="setupBody">
              {step === 0 && (
                <div className="choiceGrid">
                  {!workload && (
                    <button
                      type="button"
                      onClick={() =>
                        go("applications", p, "workloads", "create")
                      }
                    >
                      <Box />
                      <span>
                        <strong>Named workload</strong>
                        <small>
                          Separate environment, releases and secrets · OCI or
                          binary site folder
                        </small>
                      </span>
                      <ArrowRight size={16} />
                    </button>
                  )}
                  {choices
                    .filter(
                      ([k]) => !workload || (k !== "backend" && k !== "site"),
                    )
                    .map(([key, Icon, sub]) => (
                      <button
                        type="button"
                        key={key}
                        onClick={() => choose(key)}
                      >
                        <Icon />
                        <span>
                          <strong>{names[key]}</strong>
                          <small>{sub}</small>
                        </span>
                        <ArrowRight size={16} />
                      </button>
                    ))}
                </div>
              )}
              {step === 1 && (
                <>
                  <div className="actions">
                    <Button
                      icon={GitBranch}
                      aria-pressed={source === "github"}
                      onClick={() => {
                        setSource("github");
                        setError("");
                      }}
                    >
                      GitHub repository
                    </Button>
                    {staticSite ? (
                      <Button
                        icon={Upload}
                        aria-pressed={source === "files"}
                        onClick={() => {
                          setSource("files");
                          setError("");
                          setFiles({});
                        }}
                      >
                        Manual upload
                      </Button>
                    ) : (
                      <Button
                        icon={Box}
                        aria-pressed={source === "image"}
                        onClick={() => {
                          setSource("image");
                          setError("");
                          setFound(undefined);
                        }}
                      >
                        Container image
                      </Button>
                    )}
                  </div>
                  {source === "github" ? (
                    <label>
                      Public GitHub repository
                      <input
                        required
                        value={url}
                        onChange={(e) => setUrl(e.target.value)}
                        placeholder="https://github.com/owner/repository"
                      />
                      <small>
                        Inspect the default branch for manifests, ports and
                        service hints. Private repository? Supply the published
                        image or built files manually.
                      </small>
                    </label>
                  ) : staticSite ? (
                    <p>Add built files or paste HTML in the next step.</p>
                  ) : (
                    <label>
                      Image with tag or digest
                      <input
                        required
                        value={image}
                        onChange={(e) => setImage(e.target.value.trim())}
                        placeholder="ghcr.io/owner/app:v1"
                      />
                      <small>
                        Use a trusted public Linux amd64 image from GHCR or
                        Docker Hub.
                      </small>
                    </label>
                  )}
                </>
              )}
              {step === 2 && (
                <>
                  {source === "github" && found && (
                    <div className="inspected">
                      <strong>
                        {found.repository} · {found.commit.slice(0, 8)}
                      </strong>
                      <p>
                        {found.evidence.join(" · ") ||
                          "No recognized root manifest"}{" "}
                        · Suggested workload · {names[found.kind]}
                      </p>
                      {found.suggestions.length > 0 && (
                        <small>
                          Check whether you need{" "}
                          {found.suggestions.map((k) => services[k]).join(", ")}
                          . Suggestions are optional.
                        </small>
                      )}
                    </div>
                  )}
                  <>
                    {container && (
                      <>
                        <label>
                          Workload
                          <select
                            value={kind}
                            onChange={(e) => setKind(e.target.value as Kind)}
                          >
                            {(["web", "worker", "service"] as const).map(
                              (k) => (
                                <option key={k} value={k}>
                                  {names[k]}
                                </option>
                              ),
                            )}
                          </select>
                        </label>
                        {source === "github" && (
                          <p>
                            Publish a Linux amd64 image for this repository and
                            enter its tag below. Hanoryx does not build source
                            on the host.
                          </p>
                        )}
                        <label>
                          Public image
                          <input
                            required
                            value={image}
                            onChange={(e) => setImage(e.target.value.trim())}
                            placeholder={
                              repo
                                ? "ghcr.io/" + repo + ":v1"
                                : "docker.io/owner/name:tag"
                            }
                          />
                        </label>
                        <>
                          {kind !== "worker" && (
                            <label>
                              {kind === "web"
                                ? "HTTP port, then optional TCP ports"
                                : "Private TCP ports (optional)"}
                              <input
                                value={ports}
                                required={kind === "web"}
                                onChange={(e) => setPorts(e.target.value)}
                                placeholder={"8080"}
                              />
                              <small>
                                Separate ports with commas. Hanoryx assigns
                                loopback ports for SSH forwarding.
                              </small>
                            </label>
                          )}
                          {kind !== "worker" && (
                            <label>
                              Private UDP ports (optional)
                              <input
                                value={udp}
                                onChange={(e) => setUdp(e.target.value)}
                                placeholder="5353"
                              />
                              <small>
                                Loopback only. SSH port forwarding supports TCP.
                              </small>
                            </label>
                          )}
                          <label>
                            Persistent volume path
                            <input
                              value={mount}
                              required
                              onChange={(e) => setMount(e.target.value)}
                            />
                          </label>
                          <label>
                            Configuration volume path (optional)
                            <input
                              value={configMount}
                              onChange={(e) => setConfigMount(e.target.value)}
                              placeholder="/etc/app"
                            />
                          </label>
                        </>
                        {Object.entries(registry.fields).map(
                          ([name, field]) => (
                            <label key={name}>
                              {field.label}
                              {"choices" in field ? (
                                <select
                                  value={limits[name]}
                                  onChange={(e) =>
                                    setLimits({
                                      ...limits,
                                      [name]:
                                        field.type === "integer"
                                          ? Number(e.target.value)
                                          : e.target.value,
                                    })
                                  }
                                >
                                  {field.choices.map((choice) => (
                                    <option key={choice} value={choice}>
                                      {choice}{" "}
                                      {"units" in field ? field.units : ""}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <input
                                  placeholder="/health"
                                  maxLength={field.maxLength}
                                  value={limits[name]}
                                  onChange={(e) =>
                                    setLimits({
                                      ...limits,
                                      [name]: e.target.value,
                                    })
                                  }
                                />
                              )}
                              <small>{field.help}</small>
                            </label>
                          ),
                        )}
                        <details>
                          <summary>Environment secrets ({env.length})</summary>
                          <small>
                            Select existing single-line secrets from this target
                            to inject at startup. Manage values under Secrets.
                          </small>
                          {available.map((key) => (
                            <label className="toggle" key={key}>
                              <input
                                type="checkbox"
                                checked={env.includes(key)}
                                onChange={(e) =>
                                  setEnv(
                                    e.target.checked
                                      ? [...env, key]
                                      : env.filter((k) => k !== key),
                                  )
                                }
                              />
                              {key}
                            </label>
                          ))}
                        </details>
                      </>
                    )}
                    {staticSite && (
                      <>
                        {source === "github" && !found?.files && (
                          <Button
                            onClick={() =>
                              perform("Importing text assets", async () => {
                                const result = await call<Detection>(
                                  p,
                                  "inspect_repo",
                                  { repository: repository(url), site: true },
                                );
                                setFound(result);
                                setFiles(result.files!);
                              })
                            }
                          >
                            Import repository files
                          </Button>
                        )}
                        <label>
                          Site files
                          <input
                            type="file"
                            multiple
                            onChange={(e) =>
                              void upload(Array.from(e.target.files ?? []))
                            }
                          />
                        </label>
                        <label>
                          Site folder
                          <input
                            type="file"
                            multiple
                            ref={(el) => {
                              if (el) el.webkitdirectory = true;
                            }}
                            onChange={(e) =>
                              void upload(Array.from(e.target.files ?? []))
                            }
                          />
                        </label>
                        <label>
                          index.html
                          <textarea
                            rows={6}
                            value={files["index.html"] ?? ""}
                            onChange={(e) =>
                              setFiles({
                                ...files,
                                "index.html": e.target.value,
                              })
                            }
                          />
                        </label>
                        {hasPassword ? (
                          <p>Uses the existing SITE_PASSWORD.</p>
                        ) : (
                          <label>
                            Private preview password
                            <input
                              required
                              type="password"
                              autoComplete="new-password"
                              minLength={12}
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                            />
                          </label>
                        )}
                      </>
                    )}
                    {!workload && (
                      <div>
                        <strong>
                          {backend
                            ? "Select services"
                            : "Optional project services"}
                        </strong>
                        <small>
                          Provision separately. Connect your client using the
                          project API settings. Authentication does not protect
                          the app URL automatically.
                        </small>
                        {order.map((k) => (
                          <label key={k} className="toggle">
                            <input
                              type="checkbox"
                              checked={!!existing[k] || required.includes(k)}
                              disabled={
                                !!existing[k] ||
                                dependencies(
                                  selected.filter((x) => x !== k),
                                ).includes(k)
                              }
                              onChange={(e) =>
                                setSelected(
                                  e.target.checked
                                    ? [...selected, k]
                                    : selected.filter((x) => x !== k),
                                )
                              }
                            />
                            <span>
                              {services[k]}
                              {existing[k] ? " · " + existing[k] : ""}
                              <small>{descriptions[k]}</small>
                            </span>
                          </label>
                        ))}
                      </div>
                    )}
                  </>
                </>
              )}
              {step === 3 && (
                <div className="review">
                  <Line title="Workload" sub={names[kind]} />
                  {repo && (
                    <Line
                      title="Repository"
                      sub={
                        repo +
                        (found
                          ? " · inspected " + found.commit.slice(0, 8)
                          : "")
                      }
                    />
                  )}
                  {container && (
                    <>
                      <Line
                        title="Run image"
                        sub={image + " · " + cpu + " CPU · " + memory + " MiB"}
                      />
                      <Line
                        title="Persistent storage"
                        sub={[mount, configMount].filter(Boolean).join(" · ")}
                      />
                      <Line
                        title="Lifecycle"
                        sub={
                          limits.restart +
                          " · " +
                          limits.grace +
                          " s stop grace · " +
                          (limits.probePath || "Process check")
                        }
                      />
                      {plan && (
                        <Line
                          title="Resolved image · plan valid for 15 minutes"
                          sub={plan.artifact}
                        />
                      )}
                      {plan?.config.udp?.length ? (
                        <Line
                          title="Private UDP"
                          sub={plan.config.udp.join(", ")}
                        />
                      ) : null}
                      <Line
                        title="Access"
                        sub={
                          portList.length
                            ? "Loopback only · TCP " + portList.join(", ")
                            : plan?.config.udp?.length
                              ? "No TCP listeners"
                              : "No inbound ports or URL"
                        }
                      />
                      {bindings.length > 0 && (
                        <Line
                          title="Environment secrets"
                          sub={bindings
                            .map((key) => key + " v" + plan?.bindings[key])
                            .join(", ")}
                        />
                      )}
                      {replacing && (
                        <p role="alert">
                          This replaces {app.name}. Active connections close and
                          the writable layer is lost. Named data volumes are
                          reused.
                        </p>
                      )}
                    </>
                  )}
                  {staticSite && (
                    <>
                      <Line
                        title={
                          site.active ? "Replace private site" : "Private site"
                        }
                        sub={site.url + " · password required"}
                      />
                      <details>
                        <summary>
                          {Object.keys(files).length} text files
                        </summary>
                        <pre>{Object.keys(files).join("\n")}</pre>
                      </details>
                    </>
                  )}
                  {additions.length > 0 && (
                    <Line
                      title="Enable in order"
                      sub={additions.map((k) => services[k]).join(" → ")}
                    />
                  )}
                  <p>
                    Review trusted sources before deploying. Completed changes
                    persist if a later step fails.
                  </p>
                </div>
              )}
              {done.length > 0 && <p>Completed · {done.join(", ")}</p>}
              {error && <p role="alert">{error}</p>}
              {busy && <p role="status">{busy}…</p>}
              {step > 0 && (
                <div className="setupFooter">
                  <Button
                    onClick={() => move(backend && step === 2 ? 0 : step - 1)}
                  >
                    Back
                  </Button>
                  <Button primary type="submit">
                    {step === 1
                      ? source === "github"
                        ? "Inspect repository"
                        : "Continue"
                      : step === 2
                        ? "Review deployment"
                        : backend
                          ? "Apply services"
                          : replacing
                            ? "Replace container"
                            : staticSite
                              ? "Deploy privately"
                              : "Deploy application"}
                  </Button>
                </div>
              )}
            </fieldset>
          </form>
        </Panel>
      </div>
    </>
  );
}
