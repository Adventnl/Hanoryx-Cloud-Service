import { Line } from "../../components/Panel";
import { Status } from "../../components/Status";
import type { Project } from "../../domain/types";
import { demoMode } from "../../state/workspace";
import { go } from "../../state/navigation";
import { Logo } from "./Logo";

export function projectStatus(p: Project) {
  if (!demoMode) return "Active";
  const states = Object.values(p.caps);
  return p.archived
    ? "Archived"
    : states.find((s) => s !== "Ready") ||
        (p.apps.some((a) => a.state === "Stopped")
          ? "Stopped"
          : states.length || p.apps.length
            ? "Healthy"
            : "Empty");
}

export function ProjectLine({
  p,
  compact = false,
}: {
  p: Project;
  compact?: boolean;
}) {
  const states = Object.values(p.caps);
  const status = projectStatus(p);
  return (
    <Line
      icon={<Logo p={p} />}
      title={p.name}
      sub={p.routes[0]?.host || p.repo || "prj_" + p.id}
      onClick={() => go("overview", p)}
    >
      {demoMode && !compact && (
        <span className="dim optional">
          {p.apps.length} apps · {states.length} capabilities
        </span>
      )}
      <Status value={status} />
    </Line>
  );
}
