import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const id = process.argv[2],
  token = readFileSync(0, "utf8").trim();
const url = "http://127.0.0.1:7480/api/v1/projects/" + id + "/backend";
async function act(action, params = {}, key = randomUUID()) {
  const r = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer " + token,
      "idempotency-key": key,
    },
    body: JSON.stringify({ action, ...params }),
  });
  const reply = await r.json();
  if (!r.ok) throw Error(action + " " + r.status + " " + reply.error?.message);
  return reply;
}
const { data: before } = await act("web");
assert(!before.active && !before.secrets.SITE_PASSWORD, "Use a fresh project");
const pw = randomUUID(),
  name = "SITE_PASSWORD",
  key = randomUUID();
const s = await act("set_secret", { name, value: pw }, key);
assert(!JSON.stringify(s).includes(pw));
assert((await act("set_secret", { name, value: pw }, key)).replayed);
await assert.rejects(act("set_secret", { name, value: randomUUID() }, key));
await assert.rejects(
  act("deploy", { files: { "../a.html": "no", "index.html": "bad" } }),
);
const deploy = (text) =>
  act("deploy", {
    files: { "index.html": "<title>" + text + "</title><p>Private</p>" },
  });
const first = await deploy("first");
const browser = await chromium.launch();
async function view(pw, title) {
  const context = await browser.newContext(
    pw ? { httpCredentials: { username: "preview", password: pw } } : {},
  );
  try {
    const page = await context.newPage();
    const r = await page.goto(first.data.url);
    assert.equal(r.status(), 200);
    assert.equal(await page.title(), title);
  } finally {
    await context.close();
  }
}
try {
  await assert.rejects(view(null, "first"));
  await view(pw, "first");
  await deploy("second");
  await view(pw, "second");
  await assert.rejects(act("deploy", { files: { "bad.txt": "no" } }));
  await view(pw, "second");
  await act("rollback");
  await view(pw, "first");
  const rotated = randomUUID();
  await act("set_secret", { name, value: rotated });
  await assert.rejects(view(pw, "first"));
  await view(rotated, "first");
  console.log(
    "Live private releases, access, failure retention, rollback and rotation passed.",
  );
} finally {
  await browser.close();
  await act("unpublish");
}
