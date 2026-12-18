import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { chromium } from "playwright";

const directory = await mkdtemp(join(tmpdir(), "hanoryx-live-test-"));
const binary = resolve("server/target/debug/hanoryx-cloud");
const tokenFile = join(directory, "owner-token");
const token = randomBytes(32).toString("hex");
const execute = promisify(execFile);
let service;
let browser;

async function start(port = 0) {
  service = spawn(binary, [
    "--port", String(port), "--token-file", tokenFile, "serve",
    "--state", join(directory, "control.sqlite3"), "--assets", resolve("server-dist"),
  ], { stdio: ["ignore", "ignore", "pipe"] });
  service.stderr.setEncoding("utf8");
  return new Promise((done, failed) => {
    const timer = setTimeout(() => failed(new Error("Service startup timed out")), 5000);
    let output = "";
    service.once("error", failed);
    service.once("exit", (code) => {
      clearTimeout(timer);
      failed(new Error(`Service exited (${code})\n${output}`));
    });
    service.stderr.on("data", (data) => {
      output += data;
      const match = /listening on 127\.0\.0\.1:(\d+)/.exec(output);
      if (match) {
        clearTimeout(timer);
        done(Number(match[1]));
      }
    });
  });
}

async function stop() {
  if (service?.exitCode === null && service.signalCode === null) {
    const exited = once(service, "exit");
    service.kill("SIGTERM");
    await exited;
  }
}

try {
  await writeFile(tokenFile, token, { mode: 0o600 });
  const port = await start();
  const base = `http://127.0.0.1:${port}`;
  const authorization = `Bearer ${token}`;
  const cli = async (...args) => JSON.parse((await execute(
    binary, ["--json", "--port", String(port), "--token-file", tokenFile, ...args],
  )).stdout);

  assert.equal((await fetch(`${base}/api/v1/projects`)).status, 401);
  assert.equal((await fetch(`${base}/api/v1/session`, { method: "POST" })).status, 403);
  const html = await (await fetch(base)).text();
  const script = /src="(\/assets\/[^"]+\.js)"/.exec(html);
  assert.ok(script, "dashboard references its versioned script");
  const asset = await fetch(`${base}${script[1]}`, { headers: { "accept-encoding": "gzip" } });
  assert.equal(asset.headers.get("content-encoding"), "gzip");
  assert.match(asset.headers.get("cache-control"), /immutable/);
  assert.ok((await asset.text()).length > 0);
  assert.deepEqual(await cli("projects"), { projects: [], next: null });

  browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(base);
  await page.getByLabel("Owner token").fill("invalid");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("alert").getByText("Sign in with the owner token.").waitFor();
  await page.getByLabel("Owner token").fill(token);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("heading", { name: "Projects", exact: true }).waitFor();
  await page.getByLabel("Name", { exact: true }).fill("Browser workspace");
  await page.getByRole("button", { name: "Create project" }).click();
  await page.getByText("No capabilities enabled.").waitFor();
  assert.equal((await cli("projects")).projects[0].name, "Browser workspace");

  const key = randomUUID();
  const first = await cli("create", "CLI workspace", "--idempotency-key", key);
  const repeats = await Promise.all(Array.from({ length: 4 }, () =>
    cli("create", "CLI workspace", "--idempotency-key", key)));
  for (const result of repeats) assert.deepEqual(result, first);
  assert.deepEqual(await cli("operation", first.operation.id), first.operation);
  const mismatch = await fetch(`${base}/api/v1/projects`, {
    method: "POST",
    headers: { authorization, "content-type": "application/json", "idempotency-key": key },
    body: JSON.stringify({ name: "Changed request" }),
  });
  assert.equal(mismatch.status, 409);
  assert.ok(mismatch.headers.get("x-request-id"));

  await stop();
  assert.equal(await start(port), port);
  await page.reload();
  await page.getByRole("button", { name: "CLI workspace" }).waitFor();
  assert.equal((await cli("projects")).projects.length, 2);
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("heading", { name: "Sign in" }).waitFor();
  assert.equal((await page.request.get(`${base}/api/v1/projects`)).status(), 401);
  console.log("Verified dashboard, API and CLI workspace creation, idempotency, restart and sign-out.");
} finally {
  await browser?.close();
  await stop();
  await rm(directory, { recursive: true, force: true });
}
