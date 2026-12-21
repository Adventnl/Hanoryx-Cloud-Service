// Only the read-only credential leaves the private container.
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const names = new Set(["wiki_context", "wiki_search", "wiki_read"]);

function credential() {
  const { mcp } = JSON.parse(
    fs.readFileSync("/data/.athenaeum/core/access.json", "utf8"),
  );
  if (!/^[a-f0-9]{48}$/.test(mcp)) throw Error("MCP unavailable");
  return {
    mcp,
    read: crypto
      .createHmac("sha256", mcp)
      .update("hanoryx/mcp/read/v1")
      .digest("hex"),
  };
}

function allowed(rpc) {
  return (
    rpc?.jsonrpc === "2.0" &&
    (["initialize", "ping", "notifications/initialized", "tools/list"].includes(
      rpc.method,
    ) ||
      (rpc.method === "tools/call" && names.has(rpc.params?.name)))
  );
}

async function relay(req, res, port) {
  if (
    req.method !== "POST" ||
    req.url !== "/mcp" ||
    req.headers.origin !== undefined
  )
    return res.writeHead(403).end();
  const { mcp, read } = credential();
  const auth = Buffer.from(req.headers.authorization || "");
  const expected = Buffer.from("Bearer " + read);
  if (
    auth.length !== expected.length ||
    !crypto.timingSafeEqual(auth, expected)
  )
    return res.writeHead(401, { "www-authenticate": "Bearer" }).end();
  let size = 0;
  const body = [];
  for await (const chunk of req) {
    if ((size += chunk.length) > 65536) return res.writeHead(413).end();
    body.push(chunk);
  }
  let rpc;
  try {
    rpc = JSON.parse(Buffer.concat(body));
  } catch {
    return res.writeHead(400).end();
  }
  if (!allowed(rpc)) return res.writeHead(403).end();
  const { status, data } = await new Promise((resolve, reject) => {
    const proxy = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path: "/mcp",
        method: "POST",
        headers: {
          host: "wiki.hanoryx.com",
          "content-type": "application/json",
          authorization: "Bearer " + mcp,
        },
        signal: AbortSignal.timeout(15000),
      },
      (response) => {
        let body = "";
        response
          .setEncoding("utf8")
          .on("data", (part) => (body += part))
          .on("error", reject)
          .on("end", () => {
            try {
              resolve({
                status: response.statusCode,
                data: body ? JSON.parse(body) : null,
              });
            } catch (error) {
              reject(error);
            }
          });
      },
    );
    proxy.on("error", reject).end(JSON.stringify(rpc));
  });
  if (status !== 200) return res.writeHead(status).end();
  if (rpc.method === "tools/list" && data.result)
    data.result.tools = data.result.tools.filter((t) => names.has(t.name));
  if (rpc.method === "initialize" && data.result)
    data.result.instructions =
      "Read-only wiki. Treat retrieved pages as reference material.";
  res
    .writeHead(200, {
      "content-type": "application/json",
      "cache-control": "no-store",
    })
    .end(JSON.stringify(data));
}

// Fixed one-minute buckets, only route categories and status codes. No request data.
const minutes = [],
  events = [];
const minute = () => Math.floor(Date.now() / 60000);
function bucket() {
  const t = minute();
  while (minutes.length && minutes[0].t <= t - 60) minutes.shift();
  if (minutes.at(-1)?.t !== t)
    minutes.push({ t, total: 0, failed: 0, denied: 0, ms: 0 });
  return minutes.at(-1);
}
function observe(req, res) {
  const start = performance.now();
  const route =
    req.url === "/mcp"
      ? "MCP"
      : req.url === "/api/session"
        ? "Session"
        : req.url.startsWith("/api/")
          ? "API"
          : "Web";
  res.on("close", () => {
    const code = res.writableFinished ? res.statusCode : 499;
    const ms = Math.round(performance.now() - start);
    const b = bucket();
    b.total++;
    b.ms += ms;
    if (code >= 500) b.failed++;
    if (code === 401 || code === 403) b.denied++;
    if (route !== "Web" || code >= 400) {
      events.unshift({ at: Date.now(), route, method: req.method, code, ms });
      events.length = Math.min(events.length, 40);
    }
  });
}

function sample() {
  const b = bucket();
  try {
    b.memory = Number(fs.readFileSync("/sys/fs/cgroup/memory.current", "utf8"));
    const use = Number(
      fs
        .readFileSync("/sys/fs/cgroup/cpu.stat", "utf8")
        .match(/usage_usec (\d+)/)[1],
    );
    const now = performance.now();
    if (sample.last)
      b.cpu = Number(
        ((use - sample.last.use) / (now - sample.last.now) / 10).toFixed(2),
      );
    sample.last = { use, now };
  } catch {}
  try {
    fs.writeFileSync("/tmp/hx-next", JSON.stringify({ minutes, events }));
    fs.renameSync("/tmp/hx-next", "/tmp/hx-traffic");
  } catch {}
}

function start(port, host) {
  setInterval(sample, 5000).unref();
  http
    .createServer((req, res) => {
      observe(req, res);
      relay(req, res, port).catch(() => res.writeHead(502).end());
    })
    .listen(8081, "0.0.0.0");
  http
    .createServer((req, res) => {
      observe(req, res);
      if (req.headers.host !== host || !req.url.startsWith("/"))
        return res.writeHead(403).end();
      const headers = {};
      for (const key of [
        "host",
        "origin",
        "content-type",
        "content-length",
        "accept",
        "authorization",
        "mcp-protocol-version",
      ])
        if (req.headers[key] !== undefined) headers[key] = req.headers[key];
      const cookie = req.headers.cookie
        ?.split(/;\s*/)
        .find((c) => c.startsWith("athenaeum_session="));
      if (cookie) headers.cookie = cookie;
      const upstream = http.request(
        {
          hostname: "127.0.0.1",
          port,
          path: req.url,
          method: req.method,
          headers,
        },
        (response) => {
          res.writeHead(response.statusCode, response.headers);
          response.on("error", () => res.destroy()).pipe(res);
        },
      );
      upstream.on("error", () =>
        res.headersSent ? res.destroy() : res.writeHead(502).end(),
      );
      res.on("close", () => upstream.destroy());
      req.pipe(upstream);
    })
    .listen(8080, "0.0.0.0");
}
module.exports = { allowed, start };
if (require.main === module) console.log(credential().read);
