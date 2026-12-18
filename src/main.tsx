import { flushSync } from "react-dom";
import { ProjectGlobe } from "./ProjectGlobe";
import { createRoot } from "react-dom/client";
import { useEffect, useState, lazy, Suspense, type ReactNode } from "react";
import {
  Layers,
  LayoutGrid,
  FolderKanban,
  Box,
  Rocket,
  Database,
  Users,
  HardDrive,
  Braces,
  Globe,
  KeyRound,
  SquareTerminal,
  Folder,
  GitBranch,
  Activity,
  ScrollText,
  ListChecks,
  Settings,
  PanelLeft,
  ChevronsUpDown,
  ChevronRight,
  Bell,
  Search,
  Server,
  Plus,
  Check,
  LogOut,
  Menu,
  X,
} from "lucide-react";
import { ago, type Project, type Feature } from "./model";
import { save, useCloud, go, db, route, toast } from "./store";
import {
  Overlay,
  Button,
  Head,
  Panel,
  Line,
  Empty,
  Status,
  show,
  chooseProject,
  close,
  List,
} from "./ui";
import {
  Overview,
  Projects,
  newProject,
  Logo,
  enable,
  disable,
  projectSettings,
} from "./Projects";
import {
  Applications,
  Deployments,
  Repository,
  Networking,
  Logs,
} from "./Runtime";
import { Auth, Brand, Login, signedIn, logout } from "./Identity";
import { Settings as SettingsPage, Host, Operations, Metrics } from "./Admin";
import "@fontsource-variable/space-grotesk";
import "@fontsource/chakra-petch/latin-600.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "./feedback";
import "./style.css";

const DatabaseView = lazy(() =>
  import("./Database").then((m) => ({ default: m.DatabaseView })),
);
const Rest = lazy(() =>
  import("./Database").then((m) => ({ default: m.Rest })),
);
const Storage = lazy(() =>
  import("./Resources").then((m) => ({ default: m.Storage })),
);
const Files = lazy(() =>
  import("./Resources").then((m) => ({ default: m.Files })),
);
const Development = lazy(() =>
  import("./Resources").then((m) => ({ default: m.Development })),
);
const Secrets = lazy(() =>
  import("./Resources").then((m) => ({ default: m.Secrets })),
);

const nav = [
  [
    "",
    [
      ["overview", "Overview", LayoutGrid],
      ["projects", "Projects", FolderKanban],
    ],
  ],
  [
    "Infrastructure",
    [
      ["applications", "Applications", Box],
      ["deployments", "Deployments", Rocket],
      ["database", "Database", Database],
      ["auth", "Authentication", Users],
      ["storage", "Storage", HardDrive],
      ["networking", "Networking", Globe],
      ["secrets", "Secrets", KeyRound],
    ],
  ],
  [
    "Development",
    [
      ["development", "Codex sessions", SquareTerminal],
      ["repository", "Repositories", GitBranch],
      ["files", "Files", Folder],
    ],
  ],
  [
    "Monitoring",
    [
      ["metrics", "Metrics", Activity],
      ["logs", "Logs", ScrollText],
      ["operations", "Operations", ListChecks],
    ],
  ],
] as const;
const pages = [
  ...nav.flatMap((g) => [...g[1]]),
  ["rest", "REST API", Braces] as const,
  ["settings", "Settings", Settings] as const,
  ["host", "Server", Server] as const,
];
function command() {
  const { p } = route();
  const items = [
    ...pages.map(([page, name, icon]) => ({
      name,
      icon,
      hint: "Page",
      action: () =>
        go(page, ["host", "projects"].includes(page) ? undefined : p),
    })),
    ...db.projects.map((x) => ({
      name: x.name,
      icon: Layers,
      hint: "Project",
      action: () => go("overview", x),
    })),
    ...db.projects.flatMap((x) =>
      x.apps.map((a) => ({
        name: a.name,
        icon: Box,
        hint: x.name,
        action: () => go("applications", x, a.id),
      })),
    ),
    { name: "New project", icon: Plus, hint: "Action", action: newProject },
  ];
  show({
    title: "Quick search",
    body: (
      <div className="quick">
        <List
          rows={items}
          placeholder="Search pages, projects and applications"
          search={(x) => x.name + " " + x.hint}
          limit={7}
        >
          {({ name, icon: Icon, hint, action }, i) => (
            <Line
              key={i}
              title={name}
              icon={<Icon />}
              onClick={() => {
                close();
                action();
              }}
            >
              <span className="dim">{hint}</span>
            </Line>
          )}
        </List>
      </div>
    ),
  });
}
function FeaturePage({
  feature,
  view,
}: {
  feature?: Feature;
  view: (p: Project) => ReactNode;
}) {
  const { projects, p, page } = route(),
    title = pages.find((x) => x[0] === page)![1];
  const state = feature && p?.caps[feature];
  const job = db.jobs.find((j) => j.pid === p?.id && j.feature === feature);
  return (
    <>
      <Head title={title}>
        {!p && feature && (
          <Button
            primary
            icon={Plus}
            onClick={() =>
              chooseProject((x) =>
                x.caps[feature] ? go(page, x) : enable(x, feature),
              )
            }
          >
            Enable {feature}
          </Button>
        )}
        {p && feature && state === "Ready" && (
          <Button onClick={() => disable(p, feature)}>Remove {feature}</Button>
        )}
        {page === "database" && (
          <Button icon={Braces} onClick={() => go("rest", p)}>
            REST API
          </Button>
        )}
      </Head>
      {!p ? (
        <Panel title="Projects">
          <List
            rows={projects}
            search={(x) => x.name}
            placeholder="Search projects"
            empty="No active projects"
          >
            {(x) => (
              <Line
                key={x.id}
                title={x.name}
                icon={<Logo p={x} />}
                sub={
                  feature === "Database" && x.caps.Database
                    ? "hc_" + x.id
                    : "prj_" + x.id
                }
                onClick={() => go(page, x)}
              >
                {feature ? (
                  <Status value={x.caps[feature] || "Not enabled"} />
                ) : (
                  <span>{x.files.length} files</span>
                )}
              </Line>
            )}
          </List>
        </Panel>
      ) : !feature || state === "Ready" ? (
        view(p)
      ) : (
        <Panel>
          <Empty title={feature + " · " + (state || "Not enabled")}>
            {state && job && (
              <>
                <p>{job.error || job.steps[job.step]}</p>
                <Button onClick={() => go("operations", p, job.id)}>
                  View operation
                </Button>
              </>
            )}
            {!state && (
              <Button primary onClick={() => enable(p, feature)}>
                Enable {feature}
              </Button>
            )}
          </Empty>
        </Panel>
      )}
    </>
  );
}
function Page() {
  const { p, page, pid } = route();
  if (!p && pid !== "all")
    return (
      <Empty title="Project unavailable">
        <Button onClick={() => go()}>All projects</Button>
      </Empty>
    );
  if (p?.archived)
    return (
      <>
        <Head title={p.name + " · Archived"} />
        {projectSettings(p)}
      </>
    );
  switch (page) {
    case "overview":
      return <Overview />;
    case "projects":
      return <Projects />;
    case "applications":
      return <Applications />;
    case "deployments":
      return <Deployments />;
    case "networking":
      return <Networking />;
    case "database":
      return (
        <FeaturePage feature="Database" view={(p) => <DatabaseView p={p} />} />
      );
    case "auth":
      return (
        <FeaturePage feature="Authentication" view={(p) => <Auth p={p} />} />
      );
    case "rest":
      return <FeaturePage feature="REST API" view={(p) => <Rest p={p} />} />;
    case "storage":
      return <FeaturePage feature="Storage" view={(p) => <Storage p={p} />} />;
    case "development":
      return (
        <FeaturePage
          feature="Development"
          view={(p) => <Development p={p} />}
        />
      );
    case "repository":
      return (
        <FeaturePage feature="Repository" view={(p) => <Repository p={p} />} />
      );
    case "files":
      return <FeaturePage view={(p) => <Files p={p} />} />;
    case "secrets":
      return <Secrets />;
    case "logs":
      return <Logs />;
    case "metrics":
      return <Metrics />;
    case "operations":
      return <Operations />;
    case "host":
      return <Host />;
    case "settings":
      return <SettingsPage />;
    default:
      return <Overview />;
  }
}
function Shell() {
  const { p, page, pid } = route();
  const [popup, pop] = useState(""),
    [collapsed, collapse] = useState(false),
    [mobile, open] = useState(false);
  const title = pages.find((x) => x[0] === page)?.[1] || "Overview";
  document.title = title + " · " + (p ? p.name + " · " : "") + "Hanoryx Cloud";
  function toggle(name: string) {
    pop(popup === name ? "" : name);
  }
  const unread = db.jobs.some((j) => j.at > db.seen);
  useEffect(() => {
    const hide = () => {
      pop("");
      open(false);
    };
    const click = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest(".anchor")) pop("");
    };
    const resize = () => {
      if (innerWidth > 1000) open(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        pop("");
        open(false);
      }
      if (
        !document.querySelector("dialog[open]") &&
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "k"
      ) {
        e.preventDefault();
        pop("");
        command();
      }
    };
    window.addEventListener("resize", resize);
    window.addEventListener("hashchange", hide);
    window.addEventListener("pointerdown", click);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("resize", resize);
      window.removeEventListener("hashchange", hide);
      window.removeEventListener("pointerdown", click);
      window.removeEventListener("keydown", key);
    };
  }, []);
  const navigate = (key: string, target?: Project) => {
    pop("");
    open(false);
    go(key, target);
  };
  const switchProject = (x?: Project) =>
    navigate(
      ["projects", "settings", "host"].includes(page) ? "overview" : page,
      x,
    );
  return (
    <div
      className={
        "shell " + (collapsed ? "collapsed " : "") + (mobile ? "open" : "")
      }
    >
      <a
        className="skip"
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main")?.focus();
        }}
      >
        Skip to content
      </a>
      {mobile && (
        <button
          className="shade"
          aria-label="Close navigation"
          onClick={() => open(false)}
        />
      )}
      <aside>
        <div className="sideTop">
          <button onClick={() => navigate("overview")}>
            <Brand />
          </button>
          <Button
            className="mobile ghost"
            aria-label="Close menu"
            icon={X}
            onClick={() => open(false)}
          />
        </div>
        <nav>
          {nav.map(([group, items]) => (
            <div className="group" key={group}>
              {group && <div className="groupName">{group}</div>}
              {items.map(([key, name, Icon]) => (
                <a
                  href={
                    "#/" +
                    (key === "projects" ? "all" : p?.id || "all") +
                    "/" +
                    key
                  }
                  key={key}
                  aria-current={
                    page === key || (page === "rest" && key === "database")
                      ? "page"
                      : undefined
                  }
                  onClick={() => open(false)}
                >
                  <Icon />
                  {name}
                  {key === "projects" && (
                    <span className="navCount">
                      {db.projects.filter((x) => !x.archived).length}
                    </span>
                  )}
                  {key === "operations" &&
                    db.jobs.some((j) => j.status === "Running") && (
                      <i className="busy" />
                    )}
                </a>
              ))}
            </div>
          ))}
        </nav>
        <div className="sideBottom">
          <button
            aria-current={page === "settings" ? "page" : undefined}
            onClick={() => navigate("settings", p)}
          >
            <Settings />
            Settings
          </button>
          <button className="host" onClick={() => navigate("host")}>
            <span>
              <Server />
            </span>
            <span className="grow">
              hanoryx-server
              <small>
                <i />
                Online
              </small>
            </span>
            <ChevronRight size={15} />
          </button>
        </div>
      </aside>
      <section className="body" inert={mobile}>
        <header>
          <Button
            className="desktop ghost"
            icon={PanelLeft}
            aria-label="Toggle sidebar"
            onClick={() => collapse(!collapsed)}
          />
          <Button
            className="mobile ghost"
            icon={Menu}
            aria-label="Open menu"
            onClick={() => open(true)}
          />
          <span className="divider desktop" />
          <div className="anchor">
            <button
              className="selector"
              aria-expanded={popup === "projects"}
              onClick={() => toggle("projects")}
            >
              {p ? <Logo p={p} /> : <Layers size={17} />}
              <span>{p?.name || "All projects"}</span>
              <ChevronsUpDown size={14} />
            </button>
            {popup === "projects" && (
              <div className="popup left">
                <button onClick={() => switchProject()}>
                  <Layers />
                  All projects{!p && <Check />}
                </button>
                {db.projects
                  .filter((x) => !x.archived)
                  .map((x) => (
                    <button key={x.id} onClick={() => switchProject(x)}>
                      <Logo p={x} />
                      {x.name}
                      {p === x && <Check />}
                    </button>
                  ))}
                <hr />
                <button
                  onClick={() => {
                    pop("");
                    newProject();
                  }}
                >
                  <Plus />
                  New project
                </button>
              </div>
            )}
          </div>
          <span className="crumb">/</span>
          <span className="crumbTitle">{title}</span>
          <div className="grow" />
          <button
            className="globalSearch"
            onClick={command}
            aria-label="Quick search"
          >
            <Search size={16} />
            <span>Search...</span>
            <kbd>⌘ K</kbd>
          </button>
          <div className="anchor">
            <button
              className="bell"
              aria-label="Notifications"
              onClick={() => toggle("bell")}
            >
              <Bell size={18} />
              {unread && <i />}
            </button>
            {popup === "bell" && (
              <div className="popup notifications">
                <div className="panelHead">
                  <h2>Notifications</h2>
                  <button
                    className="link"
                    disabled={!unread}
                    onClick={() => {
                      db.seen = Date.now();
                      save();
                    }}
                  >
                    Mark all read
                  </button>
                </div>
                {db.jobs.slice(0, 5).map((j) => (
                  <Line
                    key={j.id}
                    title={j.action}
                    sub={j.project + " · " + ago(j.at)}
                    onClick={() => {
                      pop("");
                      go("operations", undefined, j.id);
                    }}
                  >
                    <Status value={j.status} />
                  </Line>
                ))}
              </div>
            )}
          </div>
          <span className="divider" />
          <div className="anchor">
            <button
              className="avatar"
              aria-label="Account menu"
              onClick={() => toggle("account")}
            >
              {db.display
                .split(" ")
                .map((x) => x[0])
                .join("")
                .slice(0, 2)
                .toUpperCase()}
            </button>
            {popup === "account" && (
              <div className="popup">
                <div className="profile">
                  <b>{db.display}</b>
                  <small>{db.email}</small>
                </div>
                <hr />
                <button onClick={() => navigate("settings")}>
                  <Settings />
                  Account settings
                </button>
                <button onClick={() => logout()}>
                  <LogOut />
                  Sign out
                </button>
              </div>
            )}
          </div>
        </header>
        <main data-route={page} id="main" tabIndex={-1}>
          <ProjectGlobe page={page} pid={pid} />
          {db.staleSince > 0 && (
            <div className="notice" role="status">
              <Status value="Stale data" /> Provider updates paused ·{" "}
              {ago(db.staleSince)}{" "}
              <Button
                onClick={() => {
                  db.staleSince = 0;
                  save("Provider status refreshed");
                }}
              >
                Reconnect
              </Button>
            </div>
          )}
          <div className="scene">
            <Suspense
              key={location.hash}
              fallback={<div className="skeleton" />}
            >
              <Page />
            </Suspense>
          </div>
        </main>
      </section>
    </div>
  );
}
function App() {
  useCloud();
  useEffect(() => {
    const change = () => {
      flushSync(close);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", change);
    const interval = setInterval(() => {
      if (!signedIn() && document.querySelector(".shell")) logout(true);
    }, 15000);
    return () => {
      window.removeEventListener("hashchange", change);
      clearInterval(interval);
    };
  }, []);
  return (
    <>
      {signedIn() ? <Shell /> : <Login key={route().page} />}
      <Overlay />
      <div role="status" className={toast ? "toast" : ""}>
        {toast}
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
