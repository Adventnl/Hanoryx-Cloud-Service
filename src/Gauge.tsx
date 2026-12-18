import { useState } from "react";
import { db, route } from "./store";
import { filesystems } from "./model";

function readings() {
  const { page, projects, p } = route();
  const disks = filesystems.map(([mount, total, free, value]) => ({
    label: mount + " used",
    value,
    detail: free + " free of " + total,
  }));
  function ratio<T>(label: string, items: T[], test: (item: T) => boolean) {
    const count = items.filter(test).length;
    return {
      label,
      value: items.length ? Math.round((count * 100) / items.length) : null,
      detail: count + " of " + items.length,
    };
  }
  function primary() {
    switch (page) {
      case "storage":
        return disks[1];
      case "host":
      case "settings":
        return disks[0];
      case "database":
        return ratio(
          "Tables with RLS",
          projects.flatMap((x) => x.tables),
          (x) => x.rls,
        );
      case "auth":
        return ratio(
          "Active users",
          projects.flatMap((x) => x.users),
          (x) => x.status === "Active",
        );
      case "networking":
        return ratio(
          "Public routes",
          projects.flatMap((x) => x.routes),
          (x) =>
            x.access === "Cloudflare public" || x.access === "Tailscale Funnel",
        );
      case "deployments":
        return ratio(
          "Ready releases",
          projects.flatMap((x) => x.releases),
          (x) => x.status === "Ready",
        );
      case "operations":
      case "logs":
        return ratio(
          "Failed jobs",
          db.jobs.filter((x) => !p || x.pid === p.id),
          (x) => x.status === "Failed",
        );
      case "projects":
        return ratio("Active projects", db.projects, (x) => !x.archived);
      case "development":
      case "files":
      case "repository":
        return ratio("Repos linked", projects, (x) => !!x.repo);
      case "secrets":
        return ratio(
          "In use",
          projects.flatMap((x) => x.secrets),
          (x) => x.targets.length > 0,
        );
      case "rest":
        return ratio(
          "API ready",
          projects,
          (x) => x.caps["REST API"] === "Ready",
        );
      default:
        return ratio(
          "Apps running",
          projects.flatMap((x) => x.apps),
          (x) => x.state === "Running",
        );
    }
  }
  const first = primary();
  return [first, ...disks.filter((x) => x !== first)];
}

export function Gauge() {
  const [index, select] = useState(0);
  const options = readings();
  const { label, value, detail } = options[index % options.length];
  return (
    <button
      className="gauge"
      type="button"
      title={detail + " · Show next metric"}
      aria-label={
        label +
        " " +
        (value === null ? "unavailable" : value + "%") +
        ", " +
        detail +
        ". Show next metric"
      }
      onClick={() => select((index + 1) % options.length)}
      onPointerMove={(e) => {
        const el = e.currentTarget,
          box = el.getBoundingClientRect();
        el.style.setProperty(
          "--tilt",
          ((e.clientX - box.left) / box.width - 0.5) * 42 + "deg",
        );
      }}
      onPointerLeave={(e) => e.currentTarget.style.removeProperty("--tilt")}
    >
      <span className="vessel" aria-hidden="true">
        <span
          className="water"
          style={{
            top: !value ? "125%" : value === 100 ? "-20%" : 100 - value + "%",
          }}
        >
          <i />
          <i />
          <i />
        </span>
      </span>
      <span>
        <strong>{value === null ? "—" : value + "%"}</strong>
        {label}
      </span>
    </button>
  );
}

const layers = Array.from({ length: 19 }, (_, i) => i - 9);
export function Filaments() {
  const { page } = route();
  const stack = ["database", "storage", "files", "host", "secrets"].includes(
    page,
  );
  const braid = [
    "networking",
    "auth",
    "repository",
    "deployments",
    "rest",
  ].includes(page);
  return (
    <div
      className="filaments"
      aria-hidden="true"
      onPointerMove={(e) => {
        const el = e.currentTarget,
          rect = el.getBoundingClientRect();
        el.style.setProperty(
          "--bend",
          ((e.clientY - rect.top) / rect.height - 0.5) * 36 + "px",
        );
        el.style.setProperty(
          "--pivot",
          ((e.clientX - rect.left) / rect.width) * 100 + "%",
        );
      }}
      onPointerLeave={(e) => e.currentTarget.removeAttribute("style")}
    >
      <svg viewBox="0 -40 360 80" preserveAspectRatio="none">
        {layers.map((i) => {
          const k = i * 2.7;
          const d = stack
            ? `M0 0 C80 0 84 ${k} 132 ${k} S222 ${-k} 258 ${-k} S310 0 360 0`
            : braid
              ? `M0 0 Q45 ${k * 2} 90 0 T180 0 T270 0 T360 0`
              : `M0 0 C92 0 96 ${k * 2.4} 180 0 S270 ${k} 360 0`;
          return (
            <path
              key={i}
              d={d}
              fill="none"
              stroke={i < 0 ? "#809fff" : "#61efff"}
              strokeWidth={i % 4 ? 0.7 : 1.35}
              style={{ animationDelay: i * 0.18 + "s" }}
            />
          );
        })}
      </svg>
    </div>
  );
}
