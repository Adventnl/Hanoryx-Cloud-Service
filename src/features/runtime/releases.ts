import { route } from "../../state/navigation";

export function releases() {
  return route()
    .projects.flatMap((p) => p.releases.map((r) => ({ r, p })))
    .sort((a, b) => b.r.at - a.r.at);
}
