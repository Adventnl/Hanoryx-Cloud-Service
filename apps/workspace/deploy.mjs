import { build } from "vite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
const id = process.argv[2];
if (!/^[0-9a-f-]{36}$/.test(id)) throw Error("Supply the project ID");
let token = "";
for await (const chunk of process.stdin) token += chunk;
token = token.trim();
async function act(action, options = {}) {
  const r = await fetch(
    "http://127.0.0.1:7480/api/v1/projects/" + id + "/backend",
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer " + token,
        "idempotency-key": randomUUID(),
      },
      body: JSON.stringify({ action, ...options }),
    },
  );
  const v = await r.json();
  if (!r.ok) throw Error(v.error?.message || r.status);
  return v.data;
}
const { url, anon, database } = await act("status");
const site = await act("web");
if (!site.secrets.SITE_PASSWORD)
  throw Error("Set SITE_PASSWORD in Website first");
const { output } = await build({
  configFile: false,
  build: {
    write: false,
    target: "esnext",
    rollupOptions: {
      input: fileURLToPath(new URL("./main.js", import.meta.url)),
      output: { codeSplitting: false },
    },
  },
});
if (output.length !== 1 || !output[0].code)
  throw Error("Expected a single JS bundle");
if (process.argv.includes("--init")) {
  await act("query", {
    sql: `create table app.notes (
 id uuid primary key default gen_random_uuid(),owner_id uuid not null default app.uid(),
 body text not null check(length(body) between 1 and 5000),created_at timestamptz not null default now()
 );
 alter table app.notes enable row level security;
 create policy own on app.notes to ${database}_user using(owner_id=app.uid()) with check(owner_id=app.uid());
 grant select,insert,delete on app.notes to ${database}_user;`,
  });
  await act("create_bucket", { name: "files" });
}
const result = await act("deploy", {
  files: {
    "index.html": readFileSync(
      new URL("./index.html", import.meta.url),
      "utf8",
    ),
    "main.js": output[0].code,
    "config.json": JSON.stringify({ url, anon, database }),
  },
});
console.log(result.url, result.active);
