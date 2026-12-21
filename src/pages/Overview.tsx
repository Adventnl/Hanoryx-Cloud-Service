import { Hosting } from "../live/Hosting";
import { ArrowRight, Box, Plus, Settings2 } from "lucide-react";
import { useState } from "react";
import { Button } from "../components/Button";
import { Clipboard } from "../components/Clipboard";
import { Head } from "../components/Head";
import { Empty, Line, Panel } from "../components/Panel";
import { Status } from "../components/Status";
import { ago } from "../domain/values";
import { Chart } from "../features/metrics/Chart";
import { Range } from "../features/metrics/Range";
import { Capabilities } from "../features/projects/Capabilities";
import { Logo } from "../features/projects/Logo";
import { ProjectLine } from "../features/projects/ProjectLine";
import { ProjectMap } from "../features/projects/ProjectMap";
import { newProject } from "../features/projects/projectSettings";
import { newApp } from "../features/runtime/applicationActions";
import { ReleaseLine } from "../features/runtime/ReleaseLine";
import { releases } from "../features/runtime/releases";
import { ProjectBackend } from "../live/ProjectBackend";
import { demoMode } from "../state/workspace";
import { go, route } from "../state/navigation";

export function Overview() {
  const { p, projects } = route(),
    [range, set] = useState(1);
  const recent = releases().slice(0, 5);
  const all = (page: string) => (
    <button className="link" onClick={() => go(page, p)}>
      View all <ArrowRight size={14} />
    </button>
  );
  return (
    <>
      <Head title={p?.name || "Overview"}>
        {demoMode && <Range value={range} onChange={set} />}
        {p ? (
          <>
            <Button
              icon={Settings2}
              title="Project settings"
              aria-label="Project settings"
              onClick={() => go("settings", p)}
            />
            {demoMode ? (
              <Button icon={Plus} primary onClick={() => newApp(p)}>
                New application
              </Button>
            ) : (
              <Button icon={Plus} primary onClick={() => go("deployments", p)}>
                Deploy site
              </Button>
            )}
          </>
        ) : (
          <Button icon={Plus} primary onClick={newProject}>
            New project
          </Button>
        )}
      </Head>
      {p && (
        <div className="context">
          <Logo p={p} />
          <code>prj_{p.id}</code>
          <Clipboard text={p.id} />
          <span>
            {demoMode ? "Updated" : "Created"} {ago(p.updated)}
          </span>
          <button className="link" onClick={() => go("operations", p)}>
            Operations <ArrowRight size={14} />
          </button>
        </div>
      )}
      {!p && projects.length > 0 && <ProjectMap projects={projects} />}
      {demoMode && (!p || p.apps.length > 0) && (
        <Chart
          range={range}
          scope={p ? (p.logo + 2) * 0.05 : 1}
          empty={!projects.some((x) => x.apps.length)}
        />
      )}
      <div className="split">
        {p ? (
          demoMode ? (
            <Capabilities p={p} />
          ) : (
            <ProjectBackend view="Services" />
          )
        ) : (
          <Panel
            title={
              <>
                Projects <span className="count">{projects.length}</span>
              </>
            }
            action={all("projects")}
          >
            {projects.slice(0, 5).map((x) => (
              <ProjectLine key={x.id} p={x} compact />
            ))}
            {!projects.length && <Empty title="No projects" />}
          </Panel>
        )}
        <div className="stack">
          {!demoMode && p && <Hosting key={p.id} id={p.id} />}
          {demoMode && p && (
            <Panel title="Applications" action={all("applications")}>
              {p.apps.map((a) => (
                <Line
                  key={a.id}
                  title={a.name}
                  sub={a.type}
                  icon={<Box />}
                  onClick={() => go("applications", p, a.id)}
                >
                  <Status value={a.state} />
                </Line>
              ))}
              {!p.apps.length && (
                <Line
                  title="Add a runtime"
                  sub="Docker, systemd or Cloudflare"
                  onClick={() => newApp(p)}
                />
              )}
            </Panel>
          )}
          {demoMode ? (
            <Panel title="Recent deployments" action={all("deployments")}>
              {recent.map(({ p, r }) => (
                <ReleaseLine p={p} r={r} key={r.id} compact />
              ))}
              {!recent.length && (
                <Line
                  title="New deployment"
                  onClick={() => go("deployments", p)}
                />
              )}
            </Panel>
          ) : (
            <Panel title="Deployments">
              <Line
                title="Manage private sites"
                onClick={() => go("deployments", p)}
              />
            </Panel>
          )}
          {p && (
            <Panel title="Connections">
              {(["networking", "files", "secrets"] as const).map((page, i) => (
                <Line
                  key={page}
                  title={["Networking", "Files", "Secrets"][i]}
                  onClick={() => go(page, p)}
                />
              ))}
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
