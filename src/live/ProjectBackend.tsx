import { List } from "../components/List";
import { Line, Panel } from "../components/Panel";
import { Logo } from "../features/projects/Logo";
import { go, route } from "../state/navigation";
import { Backend, type BackendView } from "./Backend";

export function ProjectBackend({ view }: { view: BackendView }) {
  const { p, projects, page } = route();
  if (p) return <Backend key={p.id + view} project={p} view={view} />;
  if (view === "Disks" && projects[0])
    return <Backend project={projects[0]} view={view} />;
  return (
    <Panel title="Select a project">
      <List
        rows={projects}
        search={(project) => project.name}
        placeholder="Search projects"
        empty="No projects"
      >
        {(project) => (
          <Line
            key={project.id}
            title={project.name}
            icon={<Logo p={project} />}
            onClick={() => go(page, project)}
          />
        )}
      </List>
    </Panel>
  );
}
