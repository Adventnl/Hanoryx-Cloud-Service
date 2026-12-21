import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const token = readFileSync(0, "utf8").trim();
const [a, b] = process.argv.slice(2);
assert(a && b && a !== b);
const browser = await chromium.launch();
const ctx = await browser.newContext();
const url = "http://127.0.0.1:7480";
const name = "browser_" + randomUUID().replaceAll("-", "");
const api = async (id, sql) => {
  const r = await ctx.request.post(
    url + "/api/v1/projects/" + id + "/backend",
    {
      headers: { "x-hanoryx-request": "1", "idempotency-key": randomUUID() },
      data: { action: "query", sql },
    },
  );
  if (!r.ok()) throw Error((await r.json()).error.message);
  return (await r.json()).data;
};
const button = (p, name) => p.getByRole("button", { name, exact: true });
const go = async (p, name) => {
  await p
    .getByRole("button", { name: /^(All projects|Hanoryx|Sandbox)$/ })
    .click();
  await p
    .locator(".popup")
    .getByRole("button", { name: new RegExp("^" + name) })
    .click();
  if (!p.url().includes("/database"))
    await p.getByRole("link", { name: "Database", exact: true }).click();
  await button(p, "SQL").waitFor();
};
const db = (id) => "p" + id.replaceAll("-", "");
const run = async (p, sql) => {
  await button(p, "SQL").click();
  await p.getByLabel("SQL", { exact: true }).fill(sql);
  await button(p, "Run SQL").click();
};
try {
  const p = await ctx.newPage(),
    q = await ctx.newPage();
  for (const page of [p, q])
    page.on("pageerror", (e) => console.error(e.message));
  await p.goto(url);
  await p.getByLabel("Owner token").fill(token);
  await button(p, "Sign in").click();
  await button(p, "Account menu").waitFor();
  await q.goto(url);
  await Promise.all([go(p, "Hanoryx"), go(q, "Sandbox")]);
  await Promise.all([p, q].map((x) => run(x, "select current_database()")));
  await Promise.all([
    p.getByRole("cell", { name: db(a), exact: true }).waitFor(),
    q.getByRole("cell", { name: db(b), exact: true }).waitFor(),
  ]);
  await run(p, "select pg_sleep(2), 'stale_response' as marker");
  await go(p, "Sandbox");
  await run(p, "select current_database()");
  await p.getByRole("cell", { name: db(b), exact: true }).waitFor();
  await p.waitForTimeout(2500);
  assert(!(await p.getByText("stale_response", { exact: true }).count()));
  await go(p, "Hanoryx");
  await api(
    a,
    "create table app." + name + "(id integer primary key,note text)",
  );
  try {
    await button(p, "Tables").click();
    await button(p, name).click();
    await button(p, "Insert row").click();
    await p
      .getByLabel("Row JSON")
      .fill(JSON.stringify({ id: 1, note: "first" }));
    await button(p, "Save row").click();
    await button(p, "Edit").click();
    await p
      .getByLabel("Row JSON")
      .fill(JSON.stringify({ id: 1, note: "second" }));
    await button(p, "Save row").click();
    await p.getByRole("cell", { name: "second" }).waitFor();
    assert.equal(
      (await api(a, "select note from app." + name))[0].note,
      "second",
    );
    await p.setViewportSize({ width: 390, height: 844 });
    await button(p, "REST API").click();
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await button(p, "Account menu").click();
    await button(p, "Sign out").click();
    await button(p, "Sign in").waitFor();
    console.log(
      "Live browser tabs, slow response, row insert/edit, mobile and logout passed.",
    );
  } finally {
    await ctx.request.post(url + "/api/v1/session", {
      headers: { "x-hanoryx-request": "1" },
      data: { token },
    });
    await api(a, "drop table app." + name);
  }
} finally {
  await ctx.request.delete(url + "/api/v1/session", {
    headers: { "x-hanoryx-request": "1" },
  });
  await browser.close();
}
