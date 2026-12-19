import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
const [a, b] = process.argv.slice(2);
assert(a && b && a !== b);
const token = readFileSync(0, "utf8").trim();
const base = "http://127.0.0.1:7480/api/v1";
async function backend(id, action, params = {}, key = randomUUID()) {
  const res = await fetch(base + "/projects/" + id + "/backend", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "idempotency-key": key,
      authorization: "Bearer " + token,
    },
    body: JSON.stringify({ action, ...params }),
  });
  const reply = await res.json();
  if (!res.ok)
    throw new Error(action + " " + res.status + " " + reply.error?.message);
  return reply.data;
}
const query = (id, sql) => backend(id, "query", { sql });
const [A, B] = await Promise.all([a, b].map((id) => backend(id, "status")));
for (const s of [A, B])
  assert.deepEqual(s.services, {
    database: "ready",
    auth: "ready",
    rest: "ready",
    storage: "ready",
  });
const sdk = (s) =>
  createClient(s.url, s.anon, {
    db: { schema: "app" },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      storageKey: s.database,
    },
  });
const app = sdk(A),
  other = sdk(B);
const name = "test_" + randomUUID().replaceAll("-", "");
const email = name + "@example.test",
  password = randomUUID(),
  bucket = name.replace("_", "-");
function ok({ data, error }) {
  if (error)
    throw new Error(
      error.message || error.error_description || JSON.stringify(error),
    );
  return data;
}
const cleanup = [];
try {
  const checks = await Promise.all(
    [a, b, a, b].map((id) =>
      query(id, "select current_database() as db,current_user as role"),
    ),
  );
  assert.deepEqual(
    checks.map((v) => v[0].db),
    [A.database, B.database, A.database, B.database],
  );
  await assert.rejects(query(a, "set role " + B.database + "_sql"));
  await assert.rejects(query(a, "select * from auth.users"));
  console.log("Scoped SQL and concurrent switching passed");
  const create = async (id, pw) => {
    await backend(id, "create_user", { email, password: pw });
    const user = (await backend(id, "users")).find((u) => u.email === email);
    cleanup.push(() => backend(id, "delete_user", { user: user.id }));
  };
  await create(a, password);
  assert(!(await backend(b, "users")).some((u) => u.email === email));
  await create(b, randomUUID());
  assert((await other.auth.signInWithPassword({ email, password })).error);
  assert((await app.auth.signUp({ email: "signup-" + email, password })).error);
  const { user, session } = ok(
    await app.auth.signInWithPassword({ email, password }),
  );
  assert.equal(ok(await app.auth.getUser()).user.id, user.id);
  for (const path of ["auth/v1/user", "rest/v1/" + name, "storage/v1/bucket"]) {
    const r = await fetch(B.url + "/" + path, {
      headers: {
        apikey: B.anon,
        authorization: "Bearer " + session.access_token,
      },
    });
    assert.equal(r.status, 401);
  }
  assert.equal(
    (
      await fetch(base + "/projects", {
        headers: { authorization: "Bearer " + session.access_token },
      })
    ).status,
    401,
  );
  ok(await app.auth.refreshSession());
  console.log(
    "App login, refresh, disabled signup and foreign-token rejection passed",
  );
  const role = A.database + "_user";
  await query(
    a,
    `create table app.${name}(id uuid primary key default app.uid(),body text not null);
 alter table app.${name} enable row level security;
 create policy own on app.${name} for all to ${role} using(id=app.uid()) with check(id=app.uid());
 grant select,insert,update,delete on app.${name} to ${role};`,
  );
  cleanup.push(() => query(a, "drop table app." + name));
  const tables = await backend(a, "tables");
  assert(tables.some((t) => t.name === name));
  assert(!(await backend(b, "tables")).some((t) => t.name === name));
  assert((await backend(a, "policies")).some((p) => p.table === name));
  assert.equal(ok(await app.rpc("uid")), user.id);
  ok(await app.from(name).insert({ body: "hello" }));
  assert(
    (await app.from(name).insert({ id: randomUUID(), body: "other" })).error,
  );
  assert.equal(ok(await app.from(name).select("*").single()).body, "hello");
  ok(await app.from(name).update({ body: "edited" }).eq("id", user.id));
  assert.equal(ok(await app.from(name).select("*").single()).body, "edited");
  ok(await app.from(name).delete().eq("id", user.id));
  console.log("Tables, policies, RPC, RLS and SDK CRUD passed");
  await backend(a, "create_bucket", { name: bucket });
  cleanup.push(() => backend(a, "delete_bucket", { name: bucket }));
  const files = app.storage.from(bucket),
    key = user.id + "/hello.txt";
  assert((await files.upload(randomUUID() + "/bad.txt", "bad")).error);
  ok(await files.upload(key, new Blob(["hi"])));
  cleanup.push(async () => ok(await files.remove([key])));
  assert.equal(await ok(await files.download(key)).text(), "hi");
  const signed = ok(await files.createSignedUrl(key, 30));
  assert.equal(await (await fetch(signed.signedUrl)).text(), "hi");
  assert(!(await fetch(signed.signedUrl.replace(A.url, B.url))).ok);
  console.log("Private files, folder isolation and signed URLs passed");
  await cleanup.pop()();
  ok(await app.auth.signOut());
} finally {
  for (const task of cleanup.reverse())
    await task().catch((e) => {
      console.error("Cleanup", e.message);
      process.exitCode = 1;
    });
}
