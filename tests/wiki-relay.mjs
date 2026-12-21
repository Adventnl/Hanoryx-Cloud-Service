import assert from "node:assert/strict";
import { allowed } from "../deploy/ubuntu/continuous/wiki.cjs";

const rpc = (method, name) => ({ jsonrpc: "2.0", method, params: { name } });
for (const name of ["wiki_context", "wiki_read", "wiki_search"]) {
  assert.equal(allowed(rpc("tools/call", name)), true);
}
for (const name of [
  "wiki_create",
  "wiki_delete",
  "wiki_read ",
  "other",
  null,
  ["wiki_read"],
]) {
  assert.equal(allowed(rpc("tools/call", name)), false);
}
assert.equal(allowed([rpc("tools/call", "wiki_create")]), false);
assert.equal(allowed(rpc("resources/subscribe")), false);
assert.equal(allowed(rpc("tools/list")), true);
console.log("Verified MCP read-only method and tool allowlist.");
