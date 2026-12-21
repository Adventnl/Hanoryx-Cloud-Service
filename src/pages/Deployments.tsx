import { ProjectBackend } from "../live/ProjectBackend";
import { demoMode } from "../state/workspace";
import { GitBranch, Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "../components/Button";
import { Head } from "../components/Head";
import { List } from "../components/List";
import { Empty, Panel } from "../components/Panel";
import { Select } from "../components/Select";
import { chooseProject } from "../features/projects/chooseProject";
import { DeploymentDetails } from "../features/runtime/DeploymentDetails";
import { newDeployment } from "../features/runtime/deploymentEditor";
import { ReleaseLine } from "../features/runtime/ReleaseLine";
import { releases } from "../features/runtime/releases";
import { go, route } from "../state/navigation";

export function Deployments() {
  return demoMode ? (
    <DemoDeployments />
  ) : (
    <>
      <Head title="Deployments" />
      <ProjectBackend view="Website" />
    </>
  );
}

function DemoDeployments() {
  const { p, detail } = route(),
    [filter, set] = useState("All statuses");
  const r = p?.releases.find((x) => x.id === detail);
  if (detail && (!r || !p)) return <Empty title="Release unavailable" />;
  if (r && p) return <DeploymentDetails p={p} r={r} />;
  return (
    <>
      <Head title="Deployments">
        {p && (
          <Button icon={GitBranch} onClick={() => go("repository", p)}>
            Repository
          </Button>
        )}
        <Button
          primary
          icon={Plus}
          onClick={() => chooseProject((x) => newDeployment(x))}
        >
          New deployment
        </Button>
      </Head>
      <Panel>
        <List
          rows={releases().filter(
            (x) => filter === "All statuses" || x.r.status === filter,
          )}
          filters={
            <Select
              label="Status"
              items={[
                "All statuses",
                "Ready",
                "Failed",
                "Building",
                "Canceled",
                "Unknown",
                "Partially applied",
              ]}
              value={filter}
              change={set}
            />
          }
          search={({ p, r }) => p.name + r.title + r.commit + r.repo}
          placeholder="Search deployments"
          empty="No deployments"
        >
          {({ p, r }) => <ReleaseLine r={r} p={p} key={r.id} />}
        </List>
      </Panel>
    </>
  );
}
