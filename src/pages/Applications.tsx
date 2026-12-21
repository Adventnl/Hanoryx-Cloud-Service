import { ProjectBackend } from "../live/ProjectBackend";
import { demoMode } from "../state/workspace";
import { Box, Cloud, Plus } from "lucide-react";
import { Button } from "../components/Button";
import { Head } from "../components/Head";
import { List } from "../components/List";
import { Empty, Line, Panel } from "../components/Panel";
import { Status } from "../components/Status";
import { chooseProject } from "../features/projects/chooseProject";
import { newApp, targets } from "../features/runtime/applicationActions";
import { ApplicationDetails } from "../features/runtime/ApplicationDetails";
import { Inventory } from "../features/runtime/Inventory";
import { go, route } from "../state/navigation";

export function Applications() {
  return demoMode ? (
    <DemoApplications />
  ) : (
    <>
      <Head title="Applications" />
      <ProjectBackend view="Site" />
    </>
  );
}

function DemoApplications() {
  const { p, projects, detail } = route();
  const a = p?.apps.find((x) => x.id === detail);
  if (detail && (!p || !a)) return <Empty title="Application unavailable" />;
  if (p && a) return <ApplicationDetails p={p} a={a} />;
  return (
    <>
      <Head title="Applications">
        <Button
          primary
          icon={Plus}
          onClick={() => chooseProject((x) => newApp(x))}
        >
          New application
        </Button>
      </Head>
      <Panel>
        <List
          rows={projects.flatMap((p) => p.apps.map((a) => ({ p, a })))}
          search={({ p, a }) => p.name + a.name + a.type}
          placeholder="Search applications"
          empty="No applications"
        >
          {({ p, a }) => (
            <Line
              key={a.id}
              title={a.name}
              icon={a.type === targets[2] ? <Cloud /> : <Box />}
              sub={p.name + " · " + a.type + " · " + a.ownership}
              onClick={() => go("applications", p, a.id)}
            >
              <Status value={a.state} />
            </Line>
          )}
        </List>
      </Panel>
      <Inventory />
    </>
  );
}
