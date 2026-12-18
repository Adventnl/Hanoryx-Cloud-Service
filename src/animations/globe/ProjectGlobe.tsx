import { db } from "../../state/workspace";
import { useProjectGlobe } from "./useProjectGlobe";

export function ProjectGlobe({
  page,
  pid,
  title,
}: {
  page: string;
  pid: string;
  title: string;
}) {
  const project = db.projects.find((p) => p.id === pid);
  const stage = useProjectGlobe({
    key: page + "/" + pid,
    name: page === "overview" && project ? project.name : title,
    map: page === "overview" && pid === "all",
  });
  return (
    <div className="globeFlight" ref={stage} aria-hidden="true">
      <span />
    </div>
  );
}
