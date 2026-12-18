import { Check, CircleX, GitBranch, LoaderCircle } from "lucide-react";
import { Line } from "../../components/Panel";
import type { Project, Release } from "../../domain/types";
import { ago } from "../../domain/values";
import { go } from "../../state/navigation";

export function ReleaseLine({
  r,
  p,
  compact = false,
}: {
  r: Release;
  p: Project;
  compact?: boolean;
}) {
  const ready = r.status === "Ready",
    building = r.status === "Building";
  return (
    <Line
      title={r.title}
      icon={
        <span
          aria-label={r.status}
          title={r.status}
          className={
            "releaseState " + (ready ? "ok" : building ? "building" : "bad")
          }
        >
          {ready ? (
            <Check size={13} strokeWidth={3} />
          ) : building ? (
            <LoaderCircle size={15} className="spin" />
          ) : (
            <CircleX size={16} />
          )}
        </span>
      }
      sub={
        <span className="commit">
          {p.name} <span>·</span> <GitBranch size={13} />
          {r.branch}
          <code>{r.commit.slice(0, 7)}</code>
        </span>
      }
      onClick={() => go("deployments", p, r.id)}
    >
      {!compact && <span className="dim optional">{r.target}</span>}
      <span className="dim age">{ago(r.at)}</span>
    </Line>
  );
}
