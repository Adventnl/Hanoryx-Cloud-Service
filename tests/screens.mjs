import { chromium } from "playwright";
const browser = await chromium.launch();
const url = process.env.URL || "http://127.0.0.1:5173/";
for (const [width, height, name] of [
  [1440, 960, "desktop"],
  [390, 844, "mobile"],
  [1280, 800, "laptop"],
]) {
  const page = await browser.newPage({
    viewport: { width, height },
    reducedMotion: "reduce",
  });
  page.on("pageerror", console.error);
  await page.goto(url);
  await page.waitForSelector(".plot", { timeout: 4000 });
  const ids = await page.evaluate(() =>
    JSON.parse(localStorage["hanoryx.ui.v1"]).projects.map((p) => p.id),
  );
  for (const view of name === "laptop"
    ? [""]
    : [
        "",
        "database",
        "overview",
        "applications",
        "deployments",
        "auth",
        "development",
        "host",
        "settings",
        "operations",
        "storage",
        "files",
        "secrets",
        "networking",
        "logs",
        "metrics",
        "rest",
        "repository",
      ]) {
    if (view)
      await page.goto(
        url +
          "#/" +
          (view === "host" || view === "settings" ? "all" : ids[0]) +
          "/" +
          view,
      );
    await page.waitForFunction(
      (view) =>
        document.querySelector("main")?.dataset.route === (view || "overview"),
      view,
    );
    await page.waitForSelector("main h1");
    await page.waitForSelector(".skeleton", { state: "hidden" });
    await page.evaluate(() => document.fonts.ready);
    const issues = await page.evaluate(() => ({
      overflow: document.body.scrollWidth > innerWidth,
      clipped: [...document.querySelectorAll("main *")]
        .filter(
          (x) =>
            x.scrollWidth > x.clientWidth + 2 &&
            x.clientWidth &&
            getComputedStyle(x).overflowX === "visible",
        )
        .map((x) => x.className || x.tagName)
        .slice(0, 5),
    }));
    if (issues.overflow || issues.clipped.length)
      console.log(name, view, issues);
    if (
      ["", "database", "overview", "applications", "auth", "host"].includes(
        view,
      )
    )
      await page.screenshot({
        path: ".impeccable/review/" + name + view + ".png",
      });
  }
  await page.close();
}
await browser.close();
