import { Check, ChevronsUpDown, Layers, Plus } from "lucide-react";
import type { Project } from "../../domain/types";
import { Logo } from "../../features/projects/Logo";
import { newProject } from "../../features/projects/projectSettings";
import { db } from "../../state/workspace";

export function ProjectSwitcher({
  p,
  expanded,
  toggle,
  close,
  switchProject,
}: {
  p?: Project;
  expanded: boolean;
  toggle: () => void;
  close: () => void;
  switchProject: (project?: Project) => void;
}) {
  return (
    <div className="anchor">
      <button className="selector" aria-expanded={expanded} onClick={toggle}>
        {p ? <Logo p={p} /> : <Layers size={17} />}
        <span>{p?.name || "All projects"}</span>
        <ChevronsUpDown size={14} />
      </button>
      {expanded && (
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
              close();
              newProject();
            }}
          >
            <Plus />
            New project
          </button>
        </div>
      )}
    </div>
  );
}
