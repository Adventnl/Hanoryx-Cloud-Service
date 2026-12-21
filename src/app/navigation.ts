import {
  Activity,
  Box,
  Braces,
  Database,
  Folder,
  FolderKanban,
  GitBranch,
  Globe,
  HardDrive,
  KeyRound,
  LayoutGrid,
  ListChecks,
  Rocket,
  ScrollText,
  Server,
  Settings,
  SquareTerminal,
  Users,
} from "lucide-react";

export const nav = [
  [
    "",
    [
      ["overview", "Overview", LayoutGrid],
      ["projects", "Projects", FolderKanban],
    ],
  ],
  [
    "Infrastructure",
    [
      ["applications", "Applications", Box],
      ["deployments", "Deployments", Rocket],
      ["database", "Database", Database],
      ["auth", "Authentication", Users],
      ["storage", "Storage", HardDrive],
      ["networking", "Networking", Globe],
      ["secrets", "Secrets", KeyRound],
    ],
  ],
  [
    "Development",
    [
      ["development", "Codex sessions", SquareTerminal],
      ["repository", "Repositories", GitBranch],
      ["files", "Files", Folder],
    ],
  ],
  [
    "Monitoring",
    [
      ["metrics", "Metrics", Activity],
      ["logs", "Logs", ScrollText],
      ["operations", "Operations", ListChecks],
    ],
  ],
] as const;

export const pages = [
  ...nav.flatMap((g) => [...g[1]]),
  ["rest", "REST API", Braces] as const,
  ["settings", "Settings", Settings] as const,
  ["host", "Server", Server] as const,
];

export function liveLink(
  key: string,
  mail: boolean,
  bridge: boolean,
  worker: boolean,
) {
  if (key === "development") return false;
  if (
    mail &&
    ["database", "auth", "storage", "rest", "files", "secrets"].includes(key)
  )
    return false;
  if (bridge && ["applications", "repository"].includes(key)) return false;
  return !(worker && key === "networking");
}
