import { filesystems } from "../../domain/constants";
import { route } from "../../state/navigation";
import { db, demoMode } from "../../state/workspace";

export function readings() {
  const { page, projects, p } = route();
  if (!demoMode) {
    const samples = projects.flatMap((project) =>
      project.runtime ? [project.runtime] : [],
    );
    const services = samples.flatMap((sample) =>
      Object.values(sample.services),
    );
    for (const project of projects) {
      if (project.workloadReady !== undefined)
        services.push(project.workloadReady ? "ready" : "unavailable");
    }
    const ready = services.filter((state) => state === "ready").length;
    const disks = (samples.find((sample) => sample.disks)?.disks ?? "")
      .split("\n")
      .slice(1)
      .flatMap((line) => {
        const columns = line.trim().split(/\s+/);
        if (!/^\d+%$/.test(columns[4] ?? "")) return [];
        return [
          {
            label: columns[5] + " used",
            value: parseInt(columns[4], 10),
            detail: "Host filesystem",
          },
        ];
      });
    return [
      {
        label: "Services ready",
        value: services.length
          ? Math.round((ready * 100) / services.length)
          : null,
        detail: services.length
          ? ready + " of " + services.length + " observed services"
          : "No service observations",
      },
      ...disks,
    ];
  }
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
