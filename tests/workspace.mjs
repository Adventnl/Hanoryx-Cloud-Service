import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const { email, password, preview } = JSON.parse(readFileSync(process.argv[3]));
const name = "hx-recovery-check.txt",
  body = "Hanoryx restore check";
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    httpCredentials: { username: "preview", password: preview },
    viewport: { width: 390, height: 844 },
  });
  page.setDefaultTimeout(90000);
  page.on("pageerror", (err) => console.log(err.message));
  page.on("response", (r) => {
    if (r.status() >= 400)
      console.log(r.status(), new URL(r.url()).pathname.split("/")[1]);
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const note = page.getByText(body, { exact: true });
  const file = page.getByText(name, { exact: true });
  await page.goto("http://" + process.argv[2] + ".localhost:7483/");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await button("Sign in").click();
  await page.getByText(email).waitFor();
  if (process.argv[4] === "create") {
    await page.getByLabel("Note", { exact: true }).fill(body);
    await button("Save").click();
    await note.waitFor();
    await page
      .getByLabel("File", { exact: true })
      .setInputFiles({
        name,
        mimeType: "text/plain",
        buffer: Buffer.from(body),
      });
    await button("Upload").click();
  }
  await file.waitFor();
  await page.reload();
  await note.waitFor();
  await file.waitFor();
  const [dl] = await Promise.all([
    page.waitForEvent("download"),
    button("Download").click(),
  ]);
  assert.equal(readFileSync(await dl.path(), "utf8"), body);
  console.log(
    "App sign-in, saved note, file and byte-for-byte download verified",
  );
  if (process.argv[4] === "cleanup") {
    page.on("dialog", (d) => d.accept());
    for (const text of [body, name]) {
      const item = page.getByRole("listitem").filter({ hasText: text });
      await item.getByText("Delete").click();
      await item.waitFor({ state: "hidden" });
    }
  }
  await button("Sign out").click();
  await button("Sign in").waitFor();
} finally {
  await browser.close();
}
