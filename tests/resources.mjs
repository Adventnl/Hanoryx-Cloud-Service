// Disposable local integration. The systemd credential command and Podman are simulated.
// The CLI, control API, runtime, upload store and HTTP site gateway are real.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { once } from "node:events";
import { readFile, mkdtemp, writeFile, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";

const cwd = await mkdtemp(join(tmpdir(), "hx-resources-"));
const binary = resolve("server/target/debug/hanoryx-cloud");
const token = randomBytes(32).toString("hex"),
  authorization = "Bearer " + token;
let server, runtime, browser;
async function stop(p) {
  if (p && p.exitCode === null && !p.signalCode) {
    const done = once(p, "exit");
    p.kill("SIGTERM");
    await done;
  }
}
async function startRuntime() {
  runtime = spawn(binary, ["--token-file", "runtime-token", "runtime"], {
    cwd,
    env: { ...process.env, PATH: cwd + ":" + process.env.PATH },
    stdio: "inherit",
  });
  for (let i = 0; i < 100; i++) {
    await new Promise((r) => setTimeout(r, 40));
    if (runtime.exitCode !== null)
      throw Error("Runtime failed. Reserve ports 7481–7483 for this test.");
    if (await fetch("http://127.0.0.1:7482/").catch(() => null)) return;
  }
  throw Error("No runtime");
}
try {
  await writeFile(join(cwd, "owner"), token);
  await writeFile(join(cwd, "runtime-token"), randomBytes(32).toString("hex"));
  await writeFile(join(cwd, "systemd-creds"), "#!/bin/sh\ncat\n", {
    mode: 0o700,
  });
  await writeFile(
    join(cwd, "podman"),
    await readFile("tests/fixtures/podman.py"),
    { mode: 0o700 },
  );
  await writeFile(
    join(cwd, "timeout"),
    `#!/bin/sh
if [ "$4" = /opt/hanoryx-cloud/runtime/hosting.py ]; then
 shift 4
 exec python3 -I "${resolve("deploy/ubuntu/hosting.py")}" "$@"
fi
exec /usr/bin/timeout "$@"
`,
    { mode: 0o700 },
  );
  await startRuntime();
  async function startControl() {
    server = spawn(
      binary,
      [
        "--port",
        "0",
        "--token-file",
        "owner",
        "serve",
        "--state",
        "test.db",
        "--assets",
        resolve("server-dist"),
      ],
      { cwd, env: { ...process.env, CREDENTIALS_DIRECTORY: cwd } },
    );
    return new Promise((done, fail) => {
      let output = "";
      server.stderr.on("data", (chunk) => {
        output += chunk;
        const match = /listening on 127\.0\.0\.1:(\d+)\n/.exec(output);
        if (match) done("http://127.0.0.1:" + match[1]);
      });
      server.once("exit", () => fail(Error(output)));
    });
  }
  let base = await startControl();
  async function post(path, data, key = randomUUID()) {
    const response = await fetch(base + "/api/v1/projects" + path, {
      method: "POST",
      headers: {
        authorization,
        "idempotency-key": key,
        "content-type": "application/json",
      },
      body: JSON.stringify(data),
    });
    const json = await response.json();
    if (!response.ok) throw Error(json.error?.message || response.status);
    return json;
  }
  const project = (await post("", { name: "Native" })).project.id;
  const other = (await post("", { name: "Other" })).project.id;
  const call = async (data, p = project) =>
    (await post("/" + p + "/backend", data)).data;
  browser = await chromium.launch();
  const page = await browser.newPage();
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  const click = async (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.goto(base);
  await page.getByLabel("Owner token").fill(token);
  await click("Sign in");
  await page.getByRole("heading", { name: "Overview", exact: true }).waitFor();
  const url = base + "/#/" + project + "/applications/workloads";
  await page.goto(url);
  await click("Create environment");
  await page.locator("input[name=name]").fill("Preview");
  await page.locator("input[name=name]").press("Enter");
  await page.getByText("Preview", { exact: true }).waitFor();
  await click("Create workload");
  await page.locator("input[name=name]").fill("Docs");
  await page
    .locator("select[name=environment]")
    .selectOption({ label: "Preview" });
  await page.locator("select[name=kind]").selectOption("site");
  await click("Create");
  await page.getByText("Private site", { exact: true }).waitFor();
  await page.reload();
  await page.getByText("Private site", { exact: true }).waitFor();
  const { workloads, environments } = await call({ action: "resources" });
  assert.equal(environments.length, 2);
  const id = workloads[0].id;
  assert.equal(workloads[0].environment, environments[1].id);
  const scope = (request, p) =>
    call({ action: "workload", workload: id, request }, p);
  await assert.rejects(scope({ action: "web" }, other), /unavailable|Unknown/);
  await assert.rejects(scope({ action: "hosting" }), /incompatible/);
  await click("Secrets");
  const secret = randomUUID();
  await page.getByLabel(/Password \(12/).fill(secret);
  await click("Save secret");
  await page.getByText("Version 1", { exact: true }).waitFor();
  await click("Uploads");
  const folder = join(cwd, "site");
  await mkdir(join(folder, "assets"), { recursive: true });
  const html = Buffer.from("<title>Example</title>");
  const bytes = randomBytes(2200000);
  await writeFile(join(folder, "assets", "sample.bin"), bytes);
  await writeFile(join(folder, "index.html"), html);
  let interrupted = false;
  await page.route("**/uploads/**", (route) => {
    if (!interrupted && route.request().url().endsWith("/1048576")) {
      interrupted = true;
      return route.abort();
    }
    return route.continue();
  });
  await page.getByLabel("Site folder").setInputFiles(folder);
  await page.getByText(/Could not reach the Hanoryx API/).waitFor();
  const [session] = await scope({ action: "uploads" });
  assert.equal(session.offsets[0], 1048576);
  const publish = (upload) => scope({ action: "publish", upload });
  await assert.rejects(publish(session.id), /Incomplete/);
  const put = (p, upload, data, auth = true) =>
    fetch(
      base + "/api/v1/projects/" + p + "/uploads/" + id + "/" + upload + "/0/0",
      { method: "PUT", headers: auth ? { authorization } : {}, body: data },
    );
  assert.equal(
    (await put(other, session.id, bytes.subarray(0, 10))).status,
    409,
  );
  assert.equal(
    (await put(project, session.id, bytes.subarray(0, 10), false)).status,
    403,
  );
  assert.equal(
    (await put(project, session.id, bytes.subarray(0, 10))).status,
    200,
  );
  assert.equal(
    (await put(project, session.id, Buffer.from("different"))).status,
    409,
  );
  await stop(runtime);
  await startRuntime();
  await page.reload();
  await page.getByLabel("Site folder").setInputFiles(folder);
  await click("Verify and publish");
  await page.getByText("Published privately.").waitFor();
  const active = await scope({ action: "web" });
  assert.equal(active.active, session.id);
  const context = await browser.newContext({
    httpCredentials: { username: "preview", password: secret },
  });
  const resource = active.url + "assets/sample.bin";
  assert.equal((await page.request.get(resource)).status(), 401);
  assert.deepEqual(await (await context.request.get(resource)).body(), bytes);
  const file = {
    path: "index.html",
    size: html.length,
    sha256: createHash("sha256").update(html).digest("hex"),
  };
  const upload = (files) =>
    scope({ action: "upload", files, expected: active.active });
  await assert.rejects(
    upload([file, { ...file, path: "../x.js" }]),
    /safe asset/,
  );
  const bad = await upload([{ ...file, sha256: "0".repeat(64) }]);
  await put(project, bad.id, html);
  await assert.rejects(publish(bad.id), /checksum/);
  await scope({ action: "cancel_upload", upload: bad.id });
  const next = await upload([file]);
  const cli = spawnSync(
    binary,
    [
      "--json",
      "--token-file",
      "owner",
      "--port",
      new URL(base).port,
      "upload-chunk",
      project,
      id,
      next.id,
      "0",
      "0",
    ],
    { cwd, input: html },
  );
  assert.equal(cli.status, 0, cli.stderr.toString());
  assert.equal(JSON.parse(cli.stdout).offset, html.length);
  assert.equal((await publish(next.id)).active, next.id);
  await assert.rejects(publish(next.id), /Stale/);
  await assert.rejects(
    scope({ action: "delete_artifact", upload: next.id }),
    /rollback slots/,
  );
  await assert.rejects(
    scope({ action: "delete_artifact", upload: active.active }),
    /rollback slots/,
  );
  assert.equal((await scope({ action: "rollback" })).active, active.active);
  assert.deepEqual(await (await context.request.get(resource)).body(), bytes);
  await page.goto(url);
  await click("Create workload");
  await page.locator("input[name=name]").fill("Indexer");
  await click("Create");
  await click("Configure container");
  await page.getByText("Background worker", { exact: true }).click();
  await click("Container image");
  await page
    .getByLabel("Image with tag or digest")
    .fill("ghcr.io/example/index:v1");
  await click("Continue");
  await click("Review deployment");
  await click("Deploy application");
  await page.getByText("Current usage").waitFor();
  await click("Manifest");
  const editor = page.getByLabel("Manifest JSON");
  const original = JSON.parse(await editor.inputValue());
  assert.equal(original.config.kind, "worker");
  await editor.fill(JSON.stringify({ ...original, unknown: true }));
  await click("Review manifest");
  await page.getByText(/Unsupported field/).waitFor();
  await editor.fill(JSON.stringify(original));
  await click("Review manifest");
  await page.getByText("Apply release", { exact: true }).waitFor();
  await click("Logs");
  await click("Read logs");
  await page.getByText("warn", { exact: true }).waitFor();
  await click("Releases");
  await page.getByText("Review rollback").waitFor();
  await click("Operations");
  await page.getByText("apply_app", { exact: true }).waitFor();
  const container = (await call({ action: "resources" })).workloads[1].id;
  const act = (request) =>
    call({ action: "workload", workload: container, request });
  const before = await act({ action: "hosting" });
  assert.deepEqual(await act({ action: "runtime_logs" }), [
    { at: "2026-01-01T12:00:00Z", level: "warn" },
  ]);
  assert.equal(
    JSON.stringify(await call({ action: "activity" })).includes(secret),
    false,
  );
  const [first] = await act({ action: "releases" });
  assert.equal(before.version, first.artifact);
  const added = await call({
    action: "create_workload",
    kind: "container",
    name: "Canary",
    environment: environments[1].id,
  });
  const destination = added.workloads.at(-1).id;
  const inPreview = (request) =>
    call({ action: "workload", workload: destination, request });
  await click("Releases");
  await page.getByLabel(/Deploy to/).selectOption(destination);
  await click("Review promotion");
  await click("Apply promotion");
  await page.getByRole("heading", { name: "Canary", exact: true }).waitFor();
  await page.getByText("Current usage").waitFor();
  assert.equal(
    (await inPreview({ action: "hosting" })).version,
    first.artifact,
  );
  const rotate = () =>
    act({ action: "set_secret", name: "API_KEY", value: randomUUID() });
  const plan = (tag, expected = before.id) =>
    act({
      action: "plan_app",
      image: "ghcr.io/example/index:" + tag,
      port: 0,
      config: { ...first.config, secrets: ["API_KEY"], expected },
    });
  await assert.rejects(plan("v2"), /Missing workload secret/);
  await rotate();
  const outdated = await plan("v2");
  await rotate();
  const apply = (plan) => act({ action: "apply_app", plan: plan.id });
  await assert.rejects(apply(outdated), /bindings changed/);
  await assert.rejects(apply(await plan("bad")), /Readiness failed/);
  assert.equal((await act({ action: "hosting" })).id, before.id);
  const nextPlan = await plan("v2");
  const request = {
    action: "workload",
    workload: container,
    request: { action: "apply_app", plan: nextPlan.id },
  };
  const key = randomUUID();
  const submit = () => post("/" + project + "/backend", request, key);
  const interruptedApply = submit().catch(() => null);
  const waitFor = async (task) => {
    for (let i = 0; i < 160; i++) {
      if (await task()) return;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw Error("Timed out waiting for a deployment checkpoint");
  };
  await waitFor(() =>
    readFile(join(cwd, "hx-app-" + container + ".cutover")).catch(() => null),
  );
  const job = (await call({ action: "activity" })).find(
    (row) => row.status === "running" && row.action.includes(container),
  );
  assert.ok(job);
  const stopped = once(server, "exit");
  server.kill("SIGKILL");
  await stopped;
  assert.equal(await interruptedApply, null);
  base = await startControl();
  await waitFor(async () => {
    const result = await fetch(base + "/api/v1/operations/" + job.operation, {
      headers: { authorization },
    });
    return (await result.json()).status === "completed";
  });
  const replay = await submit();
  assert.equal(replay.operation.id, job.operation);
  assert.equal(replay.replayed, true);
  assert.equal((await act({ action: "releases" })).length, 2);
  const promote = {
    action: "promote_app",
    source: container,
    release: nextPlan.id,
    expected: (await inPreview({ action: "hosting" })).id,
  };
  await assert.rejects(inPreview(promote), /Missing workload secret/);
  await inPreview({
    action: "set_secret",
    name: "API_KEY",
    value: randomUUID(),
  });
  assert.equal((await inPreview(promote)).bindings.API_KEY, 1);
  const newer = await act({ action: "hosting" });
  assert.notEqual(newer.version, before.version);
  await assert.rejects(apply(nextPlan), /Deployment changed/);
  const restored = await apply(
    await act({ action: "revert_app", release: first.id, expected: newer.id }),
  );
  assert.equal(restored.version, before.version);
  assert.equal((await scope({ action: "web" })).active, active.active);
  await page.goto(base + "/#/all/host/Hardware");
  await page.getByText("Runtime capacity").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Verified browser environment and site creation, restart/resume, authenticated binary delivery, isolation, stale plans, integrity and rollback. Simulated systemd-creds and Podman. Verified OCI plan, stale bindings, failed health check recovery and release rollback with the simulated provider.",
  );
} finally {
  await browser?.close();
  await stop(server);
  await stop(runtime);
  await rm(cwd, { recursive: true, force: true });
}
