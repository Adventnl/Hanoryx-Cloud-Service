import assert from "node:assert/strict";
import { preview } from "vite";
import { chromium } from "playwright";

const server = await preview({
  mode: "demo",
  preview: { host: "127.0.0.1", port: 5199 },
});
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => {
    if (message.type() === "error" && /WebGL|shader/i.test(message.text())) {
      errors.push(message.text());
    }
  });
  const main = page.locator("main");
  const globe = page.locator(".projectGlobe canvas");
  const flight = page.locator(".globeFlight");
  const heading = (name) => page.getByRole("heading", { name, exact: true });
  const idle = () =>
    page.waitForFunction(() => !document.querySelector("main").dataset.flight);
  const phase = (name) =>
    page.waitForFunction(
      (phase) => document.querySelector("main").dataset.flight === phase,
      name,
      { timeout: 5000 },
    );
  const navigate = (route) =>
    page.evaluate((hash) => (location.hash = hash), route);

  await page.goto(url);
  await globe.waitFor();
  await globe.evaluate((canvas) => {
    canvas.dataset.testIdentity = "persistent";
  });
  const before = await globe.screenshot();
  assert.notDeepEqual(
    await globe.screenshot(),
    before,
    "the globe should keep rotating",
  );
  await globe.focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("+");
  assert.equal(
    await globe.evaluate((canvas) => canvas === document.activeElement),
    true,
  );
  const box = await globe.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.4, {
    steps: 5,
  });
  await page.mouse.up();
  assert.equal(await main.getAttribute("data-route"), "overview");

  await page
    .locator(".projectMap")
    .getByRole("button", { name: /Athenaeum/ })
    .click();
  await phase("orbit");
  assert.equal(
    await flight.locator("canvas").getAttribute("data-test-identity"),
    "persistent",
  );
  await phase("approach");
  assert.equal(await flight.locator("span").textContent(), "Athenaeum");
  await phase("landing");
  await idle();
  await heading("Athenaeum").waitFor();

  await page.getByRole("link", { name: "Database", exact: true }).click();
  await heading("Database").waitFor();
  assert.equal(await main.getAttribute("data-flight"), null);
  assert.equal(await page.locator("canvas").count(), 0);
  const gauge = page.locator(".gauge");
  assert.match(await gauge.innerText(), /Tables with RLS/);
  await gauge.click();
  assert.match(await gauge.innerText(), /55%/);
  await page.goBack();
  await heading("Athenaeum").waitFor();
  await navigate("#/all/overview");
  await phase("orbit");
  await navigate("#/all/storage");
  await navigate("#/all/overview");
  await idle();
  await globe.waitFor();
  assert.equal(await globe.getAttribute("data-test-identity"), "persistent");

  await navigate("#/all/storage");
  await phase("orbit");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await idle();
  await heading("Storage").waitFor();
  assert.match(await gauge.innerText(), /26%/);
  await gauge.click();
  assert.match(await gauge.innerText(), /55%/);
  await navigate("#/all/overview");
  await page.locator(".projectGlobe").waitFor();
  assert.equal(await globe.count(), 0);
  assert.deepEqual(errors, []);

  const fallback = await browser.newPage();
  await fallback.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...options) {
      return /webgl/.test(type)
        ? null
        : getContext.call(this, type, ...options);
    };
  });
  await fallback.goto(url);
  await fallback.locator(".projectGlobe").waitFor();
  await fallback.getByRole("link", { name: "Database", exact: true }).click();
  await fallback
    .getByRole("heading", { name: "Database", exact: true })
    .waitFor();
  assert.equal(
    await fallback.locator("main").getAttribute("data-flight"),
    null,
  );
  console.log(
    "OK: rotating globe, drag and keyboard input, map flight, service transition, glass gauges, history, rapid navigation, reduced motion, and WebGL fallback",
  );
} finally {
  await browser.close();
  server.httpServer.close();
}
