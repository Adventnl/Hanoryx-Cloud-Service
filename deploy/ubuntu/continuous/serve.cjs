// A loopback-only binary needs a bridge inside its own network namespace.
const net = require("node:net");
const { spawn } = require("node:child_process");
const [, , port, binary, ...args] = process.argv;
const child = spawn(binary, args, { stdio: "inherit" });
child.on("exit", (code) => process.exit(code ?? 1));
process.on("SIGTERM", () => child.kill("SIGINT"));
if (process.env.HX_WIKI_RELAY)
  require("./wiki.cjs").start(port, process.env.HX_WIKI_RELAY);
else
  net
    .createServer((client) => {
      const app = net.connect(Number(port), "127.0.0.1");
      client.on("error", () => app.destroy()).on("close", () => app.destroy());
      app
        .on("error", () => client.destroy())
        .on("close", () => client.destroy());
      client.pipe(app).pipe(client);
    })
    .listen(8080, "0.0.0.0");
