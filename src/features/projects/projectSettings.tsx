import { Button } from "../../components/Button";
import { Clipboard } from "../../components/Clipboard";
import { confirmAction, show } from "../../components/dialogs/dialogState";
import { Info, Line, Panel } from "../../components/Panel";
import { workspace } from "../../domain/factories";
import type { Project } from "../../domain/types";
import { ago } from "../../domain/values";
import { go } from "../../state/navigation";
import { audit, busy } from "../../state/operations";
import { db } from "../../state/workspace";
import { Logo } from "./Logo";

function validate(name: string, p?: Project) {
  if (!name.trim() || name.length > 48) return "Use 1–48 characters.";
  if (
    db.projects.some(
      (x) => x !== p && x.name.toLowerCase() === name.trim().toLowerCase(),
    )
  )
    return "This project name is in use.";
}

export function newProject() {
  show({
    title: "New project",
    fields: [
      { label: "Project name", placeholder: "My project" },
      { label: "Owner", value: db.email, readonly: true },
    ],
    body: (
      <p>Start with an empty workspace. Add services when you need them.</p>
    ),
    submit: "Create project",
    run: (v) => {
      const name = v["Project name"].trim(),
        error = validate(name);
      if (error) return error;
      const p = workspace(name);
      db.projects.unshift(p);
      audit(p, "Project created");
      go("overview", p);
    },
  });
}

export function projectSettings(p: Project) {
  return (
    <>
      <Panel title="Project details">
        <Line icon={<Logo p={p} />} title={p.name} sub={"prj_" + p.id}>
          <Clipboard text={p.id} />
          <Button
            disabled={p.archived}
            onClick={() =>
              show({
                title: "Rename project",
                fields: [{ label: "Name", value: p.name }],
                run: (v) => {
                  const err = validate(v.Name, p);
                  if (err) return err;
                  p.name = v.Name.trim();
                  audit(p, "Project renamed");
                },
              })
            }
          >
            Rename
          </Button>
        </Line>
        <Info
          rows={{
            Owner: db.email,
            Created: new Date(p.created).toLocaleString(),
            Observed: ago(p.updated),
          }}
        />
      </Panel>
      <Panel title="Lifecycle">
        <Line
          title={p.archived ? "Restore project" : "Archive project"}
          sub="Applications keep running while management is paused."
        >
          <Button
            disabled={busy(p)}
            onClick={() =>
              confirmAction(
                p.archived ? "Restore project?" : "Archive project?",
                p.name,
                () => {
                  p.archived = !p.archived;
                  audit(
                    p,
                    p.archived ? "Project archived" : "Project restored",
                  );
                  go("overview", p);
                },
                p.archived ? "Restore" : "Archive",
                false,
              )
            }
          >
            {p.archived ? "Restore" : "Archive"}
          </Button>
        </Line>
        <Line
          title="Delete project"
          sub="Review resources and permanent data loss."
        >
          <Button
            danger
            disabled={busy(p)}
            onClick={() =>
              show({
                title: "Delete " + p.name + "?",
                body: (
                  <Info
                    rows={{
                      "Remove permanently": [
                        ...p.apps
                          .filter((a) => a.ownership === "Owned")
                          .map((a) => a.name),
                        ...Object.keys(p.caps),
                        p.files.length + " files",
                        p.secrets.length + " secrets",
                        p.routes.length + " routes",
                      ].join(", "),
                      "Unlink and preserve":
                        p.apps
                          .filter((a) => a.ownership !== "Owned")
                          .map((a) => a.name)
                          .join(", ") || "None",
                      "Shared · preserved":
                        "PostgreSQL cluster, host and GitHub repositories",
                    }}
                  />
                ),
                fields: [
                  { label: "Type the project name", placeholder: p.name },
                ],
                danger: true,
                submit: "Delete project",
                run: (v) => {
                  if (v["Type the project name"] !== p.name)
                    return "Name does not match.";
                  db.inventory.push(
                    ...p.apps
                      .filter((a) => a.ownership !== "Owned")
                      .map((a) => ({
                        ...a,
                        rights: [],
                        ownership: "Discovered",
                      })),
                  );
                  db.projects = db.projects.filter((a) => a !== p);
                  audit(p, "Project deleted");
                  go("projects");
                },
              })
            }
          >
            Delete
          </Button>
        </Line>
      </Panel>
    </>
  );
}
