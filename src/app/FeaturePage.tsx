import { Braces, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "../components/Button";
import { Head } from "../components/Head";
import { List } from "../components/List";
import { Empty, Line, Panel } from "../components/Panel";
import { Status } from "../components/Status";
import type { Feature, Project } from "../domain/types";
import { disable, enable } from "../features/projects/capabilityActions";
import { chooseProject } from "../features/projects/chooseProject";
import { Logo } from "../features/projects/Logo";
import { go, route } from "../state/navigation";
import { db, demoMode } from "../state/workspace";
import { pages } from "./navigation";

export function FeaturePage({
  feature,
  view,
}: {
  feature?: Feature;
  view: (p: Project) => ReactNode;
}) {
  const { projects, p, page } = route(),
    title = pages.find((x) => x[0] === page)![1];
  if (!demoMode)
    return (
      <>
        <Head title={title}>
          {page === "database" && (
            <Button icon={Braces} onClick={() => go("rest", p)}>
              REST API
            </Button>
          )}
        </Head>
        {p ? (
          view(p)
        ) : (
          <Panel title="Select a project">
            <List
              rows={projects}
              search={(x) => x.name}
              placeholder="Search projects"
              empty="No projects"
            >
              {(x) => (
                <Line
                  key={x.id}
                  title={x.name}
                  icon={<Logo p={x} />}
                  onClick={() => go(page, x)}
                />
              )}
            </List>
          </Panel>
        )}
      </>
    );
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
