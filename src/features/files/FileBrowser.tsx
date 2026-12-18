import { Download, FileText, Link2, Plus, Trash2, Upload } from "lucide-react";
import { useRef } from "react";
import { Button } from "../../components/Button";
import { confirmAction, show } from "../../components/dialogs/dialogState";
import { List } from "../../components/List";
import { Info, Line, Panel } from "../../components/Panel";
import { file } from "../../domain/factories";
import type { CloudFile, Project } from "../../domain/types";
import { ago } from "../../domain/values";
import { audit } from "../../state/operations";
import { notify } from "../../state/workspace";
import { download, safe, signed } from "./fileTransfers";

export function FileBrowser({
  p,
  bucket,
}: {
  p: Project;
  bucket?: Project["buckets"][number];
}) {
  const files = bucket ? bucket.files : p.files,
    input = useRef<HTMLInputElement>(null);
  function add(f: CloudFile) {
    if (!safe(f.name) || files.some((x) => x.name === f.name))
      return "Invalid or duplicate path.";
    if (f.size > 262144) return "Choose a file under 256 KB.";
    files.unshift(f);
    audit(p, "File added · " + f.name);
  }
  return (
    <Panel
      title={bucket?.name || "/workspace/" + p.id}
      action={
        <div className="actions">
          <input
            ref={input}
            hidden
            type="file"
            onChange={async (e) => {
              const source = e.target.files?.[0];
              e.target.value = "";
              if (!source) return;
              if (source.size > 262144)
                return notify("Choose a file under 256 KB.");
              if (
                source.type.startsWith("text/") ||
                source.name.endsWith(".json")
              ) {
                const error = add(file(source.name, await source.text()));
                if (error) notify(error);
              } else {
                const reader = new FileReader();
                reader.onload = () => {
                  const error = add({
                    name: source.name,
                    size: source.size,
                    type: source.type || "binary",
                    modified: Date.now(),
                    body: String(reader.result),
                  });
                  if (error) notify(error);
                };
                reader.onerror = () => notify("Could not read this file.");
                reader.readAsDataURL(source);
              }
            }}
          />
          <Button icon={Upload} onClick={() => input.current?.click()}>
            Upload
          </Button>
          <Button
            icon={Plus}
            primary
            onClick={() =>
              show({
                title: "New file",
                fields: [
                  { label: "Path", placeholder: "notes/readme.md" },
                  { label: "Contents", type: "textarea", optional: true },
                ],
                submit: "Create file",
                run: (v) => add(file(v.Path, v.Contents)),
              })
            }
          >
            New file
          </Button>
        </div>
      }
    >
      <List
        rows={files}
        search={(f) => f.name}
        placeholder="Search files"
        empty="No files"
      >
        {(f) => (
          <Line
            key={f.name}
            icon={<FileText />}
            title={
              <button
                className="link"
                onClick={() =>
                  show({
                    title: f.name,
                    wide: true,
                    ...(f.type
                      ? {
                          body: (
                            <Info
                              rows={{
                                Type: f.type,
                                Bytes: f.size,
                                Updated: ago(f.modified),
                              }}
                            />
                          ),
                        }
                      : {
                          fields: [
                            {
                              label: "Contents",
                              type: "textarea",
                              value: f.body,
                              optional: true,
                            },
                          ],
                          run: (v) => {
                            Object.assign(f, file(f.name, v.Contents));
                            audit(p, "File saved");
                          },
                        }),
                  })
                }
              >
                {f.name}
              </button>
            }
            sub={f.size + " B · " + ago(f.modified)}
          >
            {bucket && (
              <Button
                icon={Link2}
                aria-label="Create signed link"
                title="Signed link"
                onClick={() => signed(p, bucket.name, f)}
              />
            )}
            <Button
              icon={Download}
              aria-label="Download"
              title="Download"
              onClick={() => download(f)}
            />
            <Button
              className="ghost"
              icon={Trash2}
              aria-label="Delete file"
              onClick={() =>
                confirmAction(
                  "Delete file?",
                  f.name,
                  () => {
                    files.splice(files.indexOf(f), 1);
                    audit(p, "File deleted");
                  },
                  "Delete",
                )
              }
            />
          </Line>
        )}
      </List>
    </Panel>
  );
}
