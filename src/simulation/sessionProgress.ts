import { file } from "../domain/factories";
import type { Project } from "../domain/types";
import { age } from "../domain/values";

export function advanceSessions(projects: Project[]) {
  let changed = false;
  for (const p of projects)
    for (const s of p.sessions) {
      const t = age(s.start);
      if (s.state === "Canceling") {
        s.state = "Canceled";
        s.events.push("Execution canceled.");
      } else if (s.state === "Running" && t > 3200) {
        s.events.push(
          "Read project files",
          "Proposed change to docs/review.md. Awaiting approval.",
        );
        s.state = "Awaiting approval";
      } else if (s.state === "Applying" && t > 2200) {
        s.events.push(
          "Updated docs/review.md",
          "Checks passed. Review the change in Files.",
        );
        s.state = "Completed";
        s.changed = ["docs/review.md"];
        const doc = p.files.find((x) => x.name === s.changed[0]);
        if (doc) Object.assign(doc, file(doc.name, doc.body + "\n" + s.title));
        else p.files.push(file(s.changed[0], "# Review\n" + s.title));
      } else if (s.state === "Awaiting approval" && t > 300000) {
        s.state = "Interrupted";
        s.events.push("Approval expired. Resume to continue.");
      } else if (s.preview && s.preview.expires < Date.now()) {
        delete s.preview;
        s.events.push("Preview expired.");
      } else continue;
      changed = true;
    }
  return changed;
}
