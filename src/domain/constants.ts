export const features = [
  "Database",
  "Authentication",
  "REST API",
  "Storage",
  "Repository",
  "Development",
] as const;

export const roles = ["Start", "Stop", "Restart", "Deploy"];

export const owner = "adventnl@hanoryx.com";

export const deploySteps = [
  "Resolve commit",
  "Build artifact",
  "Stage release",
  "Verify health",
  "Promote",
];

export const filesystems = [
  ["/", "128 GB", "58 GB", 55, "SSD"],
  ["/data", "16 TB", "11.8 TB", 26, "HDD"],
] as const;
