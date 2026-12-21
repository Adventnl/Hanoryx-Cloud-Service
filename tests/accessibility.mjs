import { preview } from "vite";
import { chromium } from "playwright";
import { createRequire } from "node:module";
const server = await preview({
  mode: "demo",
  preview: { host: "127.0.0.1", port: 5197 },
});
const browser = await chromium.launch();
const page = await browser.newPage({ reducedMotion: "reduce" });
const url = server.resolvedUrls.local[0];
const issues = new Map();
try {
  await page.goto(url);
  await page.addScriptTag({
    path: createRequire(import.meta.url).resolve("axe-core/axe.min.js"),
  });
  const project = await page.evaluate(
    () => JSON.parse(localStorage["hanoryx.ui.v1"]).projects[0],
  );
  const views = [
    "overview",
    "projects",
    "applications",
    "database",
    "database/sql",
    "auth",
    "storage",
    "files",
    "development",
    "deployments",
    "secrets",
    "settings",
    "host",
    "repository",
    "logs",
    "networking",
    "metrics",
    "operations",
    "rest",
  ];
  for (const view of views) {
    const id = ["overview", "projects", "host", "settings"].includes(view)
      ? "all"
      : project.id;
    await page.goto(url + "#/" + id + "/" + view);
    await page.waitForFunction(
      (expected) =>
        document.querySelector("main")?.getAttribute("data-route") === expected,
      view.split("/")[0],
      { timeout: 3000 },
    );
    await page.waitForSelector("main h1");
    const violations = await page.evaluate(async () =>
      (
        await window.axe.run(document, {
          runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
        })
      ).violations.map((v) => [
        v.id,
        v.nodes.map((n) => [n.target, n.failureSummary]),
      ]),
    );
    for (const [id, nodes] of violations)
      for (const [target, msg] of nodes)
        if (!issues.has(id + target)) issues.set(id + target, [view, msg]);
  }
  for (const [key, value] of issues) console.error(key, value);
  console.log(views.length, "routes checked,", issues.size, "unique issues");
  if (issues.size) process.exitCode = 1;
} finally {
  await browser.close();
  server.httpServer.close();
}
