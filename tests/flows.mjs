import { chromium } from "playwright";
import assert from "node:assert/strict";
import { preview } from "vite";
const server = await preview({
  mode: "demo",
  preview: { host: "127.0.0.1", port: 5193 },
});
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch();
const errors = [];
const context = await browser.newContext({ reducedMotion: "reduce" });
const page = await context.newPage();
page.setDefaultTimeout(5000);
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (e) => {
  if (e.type() === "error") errors.push(e.text());
});
const click = (name, scope = page) =>
  scope.getByRole("button", { name, exact: true }).click();
const text = (str, scope = page) =>
  scope.getByText(str, { exact: true }).first();
const form = page.locator("dialog");
const field = (label, value) =>
  form.getByLabel(label, { exact: true }).fill(value);
const state = () =>
  page.evaluate(() => JSON.parse(localStorage["hanoryx.ui.v1"]));
const link = async (path, p = "all") => {
  await page.goto(url + "#/" + p + "/" + path);
  await page.waitForSelector("main h1");
  await page.waitForSelector(".skeleton", { state: "hidden" });
};
const submit = () => form.locator("[type=submit]").click();
try {
  await page.goto(url);
  await page.waitForSelector(".plot");
  const [a, b, web] = (await state()).projects;
  await page.getByText("Bandwidth", { exact: true }).first().click();
  await page
    .getByRole("slider", { name: "Bandwidth history" })
    .press("ArrowLeft");
  await page.keyboard.press("Control+k");
  await form.locator("input").fill("Database");
  await text("Database", form).click();
  await text(a.name, page.locator("main")).click();
  await text(a.users[0].email).waitFor();
  await click("SQL editor");
  await click("Run query");
  await page.locator(".selector").click();
  await text(b.name, page.locator(".popup")).click();
  await text(b.users[0].email).waitFor();
  await page.waitForTimeout(410);
  assert(
    !(await page
      .locator("main")
      .innerText()
      .then((t) => t.includes(a.users[0].email))),
  );
  await click("Insert row");
  await field("email", "sample@example.test");
  await field("plan", "Free");
  await submit();
  await text("sample@example.test").waitFor();
  await click("SQL editor");
  await page.locator("textarea").fill("select count(*) from profiles;");
  await click("Run query");
  await text("7", page.locator("tbody")).waitFor();
  await page.locator("textarea").fill("select * from documents;");
  await click("Run query");
  await text("Table unavailable in hc_" + b.id).waitFor();
  assert.equal((await state()).projects[0].tables[0].rows.length, 6);
  console.log("OK: search, switching, scoped SQL, row edit and negative query");
  await link("settings");
  await page.getByLabel("Next outcome").selectOption("Provider timeout");
  await link("overview");
  await click("New project");
  await field("Project name", "Sandbox");
  await submit();
  await text("Sandbox", page.locator("h1")).waitFor();
  const project = (await state()).projects[0];
  assert.deepEqual(project.caps, {});
  assert.equal(
    project.apps.length + project.files.length + project.releases.length,
    0,
  );
  await text("Database", page.locator("main")).click();
  await submit();
  await text("Unknown", page.locator(".status")).waitFor();
  await click("Retry");
  await page.reload();
  await text("Ready", page.locator(".status")).waitFor({ timeout: 9500 });
  assert.deepEqual((await state()).projects[0].caps, { Database: "Ready" });
  await link("auth", project.id);
  await click("Enable Authentication");
  await submit();
  await click("Cancel", page.locator("main"));
  await text("Canceled", page.locator(".status")).waitFor();
  console.log("OK: empty project, timeout, retry, reload, cancel");
  await link("auth", b.id);
  await click("App sign-in");
  await click("Sign up", form);
  await field("Email", "one@example.com");
  await field("Password", "example123");
  await submit();
  await form.getByRole("alert").waitFor();
  await click("Cancel", form);
  await click("Invite myself");
  await submit();
  await text("adventnl@hanoryx.com", page.locator("main")).click();
  await click("Open email link");
  await field("New password", "example123");
  await submit();
  await text("Application only").waitFor();
  await click("Close", form);
  await link("secrets", a.id);
  await click("New secret");
  await field("Name", "DEPLOY_TOKEN");
  await field("Value", "sample-only-Kj2Z");
  await submit();
  await click("Authorize", page.locator(".line").first());
  await submit();
  assert(!JSON.stringify(await state()).includes("sample-only-Kj2Z"));
  await link("storage", a.id);
  await text("media").click();
  await click("New file");
  await field("Path", "../test");
  await submit();
  await form.getByRole("alert").waitFor();
  await field("Path", "docs/test");
  await submit();
  await text("docs/test").waitFor();
  await page.getByLabel("Create signed link").first().click();
  await click("Open link");
  await page.locator(".empty").waitFor();
  await Promise.all([page.waitForEvent("download"), click("Download")]);
  console.log(
    "OK: identity, registration denial, owner invite, secret masking, object upload and link",
  );
  await link("development", a.id);
  await click("New session");
  await field("Task", "Review changes");
  await submit();
  await click("Disconnect");
  await page.waitForTimeout(3900);
  await click("Reconnect");
  await click("Approve change");
  await text("Completed", page.locator(".status")).waitFor();
  await text("Create private preview").click();
  await submit();
  await text("Private · :5173").click();
  await text("Back to session").waitFor();
  assert(
    (await state()).projects
      .find((x) => x.id === a.id)
      .files.some((f) => f.name === "docs/review.md"),
  );
  console.log("OK: disconnect, replay, approval, file change, preview");
  await link("applications", a.id);
  await text(a.apps[0].name).click();
  await click("Stop");
  await submit();
  await text("Stopped").waitFor();
  await click("Start");
  await submit();
  await text("Running").waitFor();
  await link("deployments", web.id);
  await click("New deployment");
  await form.getByLabel("Build executor").selectOption("Cloudflare");
  await submit();
  await text("Ready", page.locator(".status")).waitFor({ timeout: 9500 });
  await text("View deployment").click();
  await text("Workers Static Assets").waitFor();
  await link("settings");
  await page.getByLabel("Next outcome").selectOption("Build failed");
  await link("repository", a.id);
  await click("Simulate push");
  await submit();
  await text("Failed", page.locator(".status")).waitFor();
  const history = (await state()).projects.find((x) => x.id === a.id).releases;
  assert.equal(history[0].trigger, "GitHub");
  assert.equal(history.find((x) => x.status === "Ready").id, a.releases[0].id);
  console.log(
    "OK: stop/start, Cloudflare release, failed GitHub push preserves live release",
  );
  await link("settings");
  await click("Expire session");
  await text("Session expired").waitFor();
  await click("Forgot password?");
  await click("Send recovery link");
  await click("Open recovery link");
  await page.getByLabel("Password").fill("demo-only-123");
  await click("Update password");
  await page.getByLabel("Password").fill("demo-only-123");
  await click("Sign in");
  await page.waitForSelector(".plot");
  console.log("OK: expiry, recovery and owner login");

  await link("settings");
  await click("Pause feed");
  await text("Stale data").waitFor();
  await click("Reconnect");
  await click("Start setup");
  await submit();
  await page.getByLabel("Name", { exact: true }).fill("Demo Owner");
  await page.getByLabel("Password").fill("demo-only-123");
  await click("Create owner");
  await page.waitForSelector(".plot");
  console.log("OK: stale feed recovery and owner setup");
  await link("applications", b.id);
  await page.getByRole("button", { name: "Link", exact: true }).first().click();
  await submit();
  await text("Linked").waitFor();
  assert.equal(
    await page.getByRole("button", { name: "Stop", exact: true }).count(),
    0,
  );
  await click("Settings", page.locator("main"));
  await click("Manage");
  await form.getByLabel("Stop").selectOption("Allow");
  await submit();
  await click("Overview", page.locator("main"));
  await page.getByRole("button", { name: "Stop", exact: true }).waitFor();
  assert.equal(
    await page.getByRole("button", { name: "Restart", exact: true }).count(),
    0,
  );
  await click("Settings", page.locator("main"));
  await click("Unlink");
  await submit();
  await text("Discovered services").waitFor();
  assert.equal((await state()).inventory.length, 3);
  console.log("OK: discovered, linked, limited rights, non-destructive unlink");
  await link("database", a.id);
  await text(a.users[0].email).waitFor();
  const second = await page.context().newPage();
  second.setDefaultTimeout(5000);
  await second.goto(url + "#/" + b.id + "/database");
  await text(b.users[0].email, second).waitFor();
  await click("Insert row", second);
  await fieldInSecond("email", "second-tab@example.com");
  await fieldInSecond("plan", "Free");
  async function fieldInSecond(label, value) {
    await second
      .locator("dialog")
      .getByLabel(label, { exact: true })
      .fill(value);
  }
  await click("Insert row");
  await second.locator("dialog [type=submit]").click();
  await text("second-tab@example.com", second).waitFor();
  await field("email", "other-tab@example.com");
  await field("plan", "Free");
  await submit();
  await form.getByRole("alert").waitFor();
  await click("Cancel", form);
  assert.equal(await text("second-tab@example.com").count(), 0);
  assert.equal(
    (await state()).projects.find((p) => p.id === b.id).tables[0].rows.length,
    8,
  );
  await second.close();
  console.log("OK: concurrent project tabs and stale edit guard");
  await page.evaluate((id) => {
    const state = JSON.parse(localStorage["hanoryx.ui.v1"]);
    state.projects.find((p) => p.id === id).tables[1].rows = Array.from(
      { length: 25000 },
      (_, i) => ({ id: String(i), title: "record-" + i, published: "true" }),
    );
    localStorage["hanoryx.ui.v1"] = JSON.stringify(state);
  }, a.id);
  await page.reload();
  await click("documents");
  await text("record-24").waitFor();
  assert.equal(await page.locator("tbody tr").count(), 25);
  await page.getByLabel("Filter rows").fill("record-24999");
  await text("record-24999").waitFor();
  assert.equal(await page.locator("tbody tr").count(), 1);
  console.log("OK: 25,000 records, 25 rendered rows, search last record");
  await page.setViewportSize({ width: 390, height: 844 });
  await click("Open menu");
  await page.getByRole("link", { name: "Overview" }).click();
  await page.locator(".plot").waitFor();
  await page.getByLabel("Time range").selectOption("2");
  await page.getByLabel("Quick search").click();
  await form.locator("input").fill("Secrets");
  await form.locator("input").press("Enter");
  await page.getByRole("heading", { name: "Secrets", exact: true }).waitFor();
  assert.equal(
    await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    true,
  );
  console.log("OK: mobile drawer, time range and keyboard palette");
  assert.deepEqual(errors, []);
} catch (e) {
  console.error(await page.locator("body").innerText(), errors);
  throw e;
} finally {
  await browser.close();
  server.httpServer.close();
}
