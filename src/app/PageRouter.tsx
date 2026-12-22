import { lazy } from "react";
import { Button } from "../components/Button";
import { Head } from "../components/Head";
import { Empty } from "../components/Panel";
import { EventLog } from "../features/logs/EventLog";
import { projectSettings } from "../features/projects/projectSettings";
import { Workloads } from "../live/Workloads";
import { Hosting } from "../live/Hosting";
import { ProjectBackend } from "../live/ProjectBackend";
import { demoMode } from "../state/workspace";
import { Applications } from "../pages/Applications";
import { Auth } from "../pages/Auth";
import { Deployments } from "../pages/Deployments";
import { Host } from "../pages/Host";
import { Metrics } from "../pages/Metrics";
import { Networking } from "../pages/Networking";
import { Operations } from "../pages/Operations";
import { Overview } from "../pages/Overview";
import { Projects } from "../pages/Projects";
import { Repository } from "../pages/Repository";
import { Settings as SettingsPage } from "../pages/Settings";
import { go, route } from "../state/navigation";
import { FeaturePage } from "./FeaturePage";

const DatabaseView = lazy(() =>
  import("../pages/Database").then((m) => ({ default: m.DatabaseView })),
);

const Rest = lazy(() =>
  import("../pages/Rest").then((m) => ({ default: m.Rest })),
);

const Storage = lazy(() =>
  import("../pages/Storage").then((m) => ({ default: m.Storage })),
);

const FileBrowser = lazy(() =>
  import("../features/files/FileBrowser").then((m) => ({
    default: m.FileBrowser,
  })),
);

const Development = lazy(() =>
  import("../pages/Development").then((m) => ({ default: m.Development })),
);

const Secrets = lazy(() =>
  import("../pages/Secrets").then((m) => ({ default: m.Secrets })),
);

export function hostingRoute() {
  const { p, page } = route();
  return (
    !demoMode &&
    !!p &&
    [
      "overview",
      "applications",
      "deployments",
      "networking",
      "repository",
      "logs",
      "metrics",
      "settings",
    ].includes(page)
  );
}

export function Page() {
  const { p, page, pid } = route();
  if (!p && pid !== "all")
    return (
      <Empty title="Project unavailable">
        <Button onClick={() => go()}>All projects</Button>
      </Empty>
    );
  if (
    p &&
    !demoMode &&
    page === "applications" &&
    route().detail === "workloads"
  )
    return <Workloads key={p.id + route().tab + route().section} p={p} />;
  if (p && hostingRoute()) return <Hosting key={p.id} p={p} />;
  if (!demoMode && page === "development")
    return <Empty title="No live session provider" />;
  if (!demoMode && page === "repository") return <Applications />;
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
      return (
        <FeaturePage
          view={(p) =>
            demoMode ? <FileBrowser p={p} /> : <ProjectBackend view="Files" />
          }
        />
      );
    case "secrets":
      return <Secrets />;
    case "logs":
      return demoMode ? (
        <EventLog />
      ) : (
        <>
          <Head title="Logs" />
          <ProjectBackend view="Activity" />
        </>
      );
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
