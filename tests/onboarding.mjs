import assert from "node:assert/strict";

// Exercise the production bundle against a recording runtime, never a real deployment.
export async function onboarding(page, base, project) {
  const changes = [];
  const reads = [];
  const plans = [];
  let dropRead = false;
  const services = {};
  const url = base + "/#/" + project.id + "/applications/new";
  const route = "**/projects/" + project.id + "/backend";
  let app = {};
  await page.route(route, async (request) => {
    const body = request.request().postDataJSON();
    const { action } = body;
    reads.push(action);
    if (dropRead && action === "hosting") {
      dropRead = false;
      return request.abort("connectionclosed");
    }
    let data;
    if (["usage", "activity"].includes(action)) data = [];
    else if (action === "hosting") data = app;
    else if (action === "web")
      data = { url: "http://test.localhost:7483", secrets: {} };
    else if (action === "status") data = { services };
    else if (action === "plan_app") {
      plans.push(body);
      data = {
        ...body,
        artifact: "a".repeat(64),
        id: "reviewed",
        bindings: {},
      };
    } else if (action === "inspect_repo") {
      assert.equal(body.repository, "stalwartlabs/stalwart");
      data = {
        repository: body.repository,
        commit: "abc12345",
        kind: "web",
        suggestions: [],
        evidence: ["Dockerfile"],
        image: "",
        port: 8080,
      };
    } else {
      changes.push(body);
      if (action === "enable") services[body.service] = "ready";
      data = { services };
    }
    await request.fulfill({ json: { data } });
  });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const select = async (kind) => {
    await page.goto(url);
    await page.locator(".choiceGrid").getByText(kind, { exact: true }).click();
  };
  const manual = async (kind) => {
    await select(kind);
    await click("Container image");
    await page
      .getByLabel("Image with tag or digest")
      .fill("ghcr.io/owner/example:v1");
    await click("Continue");
  };
  try {
    await page.goto(url);
    await page.locator(".choiceGrid").waitFor();
    assert.doesNotMatch(
      await page.locator(".choiceGrid").innerText(),
      /Stalwart|Bridge|Mail relay/,
    );
    await manual("Background worker");
    assert.equal(await page.getByLabel(/port/i).count(), 0);
    await page.getByLabel(/Object storage/).check();
    assert.equal(await page.locator(".toggle input:checked").count(), 3);
    await click("Review deployment");
    await page.getByText(/No inbound ports or URL/).waitFor();
    assert.equal(changes.length, 0);
    await click("Deploy application");
    await page.locator(".hostSummary").waitFor();
    assert.deepEqual(
      changes.map((b) => b.service || b.action),
      ["database", "auth", "storage", "apply_app"],
    );
    assert.equal(plans[0].port, 0);
    assert.equal(changes[3].plan, "reviewed");
    changes.length = 0;
    await manual("Web app or API");
    const port = page.getByLabel(/HTTP port/);
    await port.fill("8080,8080");
    await click("Review deployment");
    await page.getByText(/distinct TCP ports/).waitFor();
    await port.fill("8080, 9001");
    await click("Review deployment");
    await page.getByText(/TCP 8080, 9001/).waitFor();
    await click("Back");
    assert.equal(await port.inputValue(), "8080, 9001");
    await page.goto(base + "/#/" + project.id + "/overview");
    await select("Web app or API");
    await page
      .getByLabel("Public GitHub repository")
      .fill("https://github.com/stalwartlabs/stalwart.git");
    await click("Inspect repository");
    await page.getByText("Configure Web app or API").waitFor();
    await page
      .getByLabel("Public image")
      .fill("docker.io/stalwartlabs/stalwart:v1");
    await page
      .getByLabel("Configuration volume path (optional)")
      .fill("/etc/custom");
    await page.getByLabel("Private UDP ports (optional)").fill("5353");
    await click("Review deployment");
    await page.getByText(/\/etc\/custom/).waitFor();
    await click("Deploy application");
    await page.locator(".hostSummary").waitFor();
    assert.equal(changes.length, 1);
    assert.equal(plans.at(-1).config.kind, "web");
    assert.deepEqual(plans.at(-1).config.udp, [5353]);
    assert.equal(plans.at(-1).port, 8080);
    changes.length = 0;
    await select("Static site");
    await click("Continue");
    await page.getByLabel("index.html").fill("<h1>Test site</h1>");
    await page.getByLabel("Private preview password").fill("example-only-123");
    await click("Review deployment");
    assert.doesNotMatch(
      await page.locator("main").innerText(),
      /example-only-123/,
    );
    await click("Deploy privately");
    await page.locator(".hostSummary").waitFor();
    assert.deepEqual(
      changes.map((b) => b.action),
      ["set_secret", "deploy"],
    );
    Object.keys(services).forEach((k) => delete services[k]);
    app = {
      name: "test",
      state: "running",
      version: "v1",
      restarts: 0,
      bytes: 50,
      config: {
        domain: "wiki.hanoryx.com",
        kind: "web",
        memory: 512,
        repository: "owner/repo",
        secrets: [],
        ports: [8080],
      },
      traffic: {
        minutes: [
          {
            t: 1,
            total: 6,
            failed: 1,
            denied: 2,
            ms: 42,
            memory: 1048576,
            cpu: 1,
          },
        ],
        events: [
          { at: 60000, route: "Session", method: "POST", code: 401, ms: 8 },
        ],
      },
    };
    dropRead = true;
    const before = reads.length;
    await click("Refresh");
    await page.getByText("Origin metrics").waitFor();
    assert.equal(reads.slice(before).filter((x) => x === "hosting").length, 2);
    const count = reads.length;
    for (const tab of [
      "Metrics",
      "Observability",
      "Deployments",
      "Services",
      "Overview",
      "Metrics",
    ]) {
      await page.locator(".hostTabs").getByText(tab, { exact: true }).click();
      await page
        .locator(".hostTabs [aria-current=page]")
        .filter({ hasText: tab })
        .waitFor();
      assert.equal(await page.getByText("Checking services…").count(), 0);
      assert.equal(
        await page
          .locator(".hosting")
          .evaluate((e) => getComputedStyle(e).animationName),
        "none",
      );
      if (tab === "Metrics")
        assert.equal(await page.locator(".trafficCard").count(), 6);
      if (tab === "Observability")
        await page.getByText("POST · Session").waitFor();
    }
    assert.equal(
      reads.length,
      count,
      "Tab changes must reuse the project snapshot",
    );
    app = {
      name: "Proton Mail Bridge",
      imap: true,
      smtp: true,
      version: "test",
      state: "active",
      bytes: 32,
      files: 1,
      started: "now",
      restarts: 0,
    };
    await click("Refresh");
    await page.getByText("Connections", { exact: true }).first().waitFor();
    await page.goto(base + "/#/" + project.id + "/applications");
    await page.locator(".hostSummary").waitFor();
    assert.doesNotMatch(
      await page.locator("main").innerText(),
      /Enable Database|Deploy site|Services\n|Edit deployment/,
    );
    await click("Connections");
    await page.getByText(/1143/).waitFor();
    console.log(
      "Verified workload choices, dependencies, ports, review, GitHub detection, site deployment and Bridge controls.",
    );
  } finally {
    await page.unroute(route);
  }
}
