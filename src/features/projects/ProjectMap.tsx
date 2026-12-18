import { Status } from "../../components/Status";
import type { Project } from "../../domain/types";
import { go } from "../../state/navigation";
import { Logo } from "./Logo";
import { projectStatus } from "./ProjectLine";

export function ProjectMap({ projects }: { projects: Project[] }) {
  return (
    <section className="projectMap" aria-label="Project shortcuts">
      <div className="projectGlobe" data-globe-dock />
      {projects.slice(0, 6).map((project, i) => (
        <button
          key={project.id}
          className={i < 3 ? "node" : "node rightNode"}
          style={{ gridRow: (i % 3) + 1, gridColumn: i < 3 ? 1 : 3 }}
          onClick={() => go("overview", project)}
        >
          <Logo p={project} />
          <span>
            <strong>{project.name}</strong>
            <Status value={projectStatus(project)} />
          </span>
        </button>
      ))}
    </section>
  );
}
