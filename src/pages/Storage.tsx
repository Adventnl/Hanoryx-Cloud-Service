import { Backend } from "../live/Backend";
import { Folder, Plus } from "lucide-react";
import { Button } from "../components/Button";
import { confirmAction, show } from "../components/dialogs/dialogState";
import { Empty, Line, Panel } from "../components/Panel";
import { Status } from "../components/Status";
import type { Project } from "../domain/types";
import { FileBrowser } from "../features/files/FileBrowser";
import { download } from "../features/files/fileTransfers";
import { go, route } from "../state/navigation";
import { audit } from "../state/operations";
import { notify, demoMode } from "../state/workspace";

export function Storage({ p }: { p: Project }) {
  return demoMode ? (
    <DemoStorage p={p} />
  ) : (
    <Backend project={p} view="Buckets" />
  );
}

function DemoStorage({ p }: { p: Project }) {
  const { detail, tab } = route(),
    b = p.buckets.find((x) => x.name === detail);
  if (tab) {
    const access = () => {
      const r = JSON.parse(sessionStorage.getItem("link-" + tab) || "null");
      if (r?.pid === p.id && r.bucket === detail && r.expires > Date.now())
        return b?.files.find(
          (f) => f.name === r.file && f.modified === r.modified,
        );
    };
    const f = access();
    return (
      <Empty title={f?.name || "Link expired or unavailable"}>
        {f && (
          <Button
            onClick={() => (access() ? download(f) : notify("Link expired"))}
          >
            Download
          </Button>
        )}
        <Button onClick={() => go("storage", p)}>All buckets</Button>
      </Empty>
    );
  }
  if (b)
    return (
      <>
        <div className="actions">
          <Button onClick={() => go("storage", p)}>All buckets</Button>
          <Button
            onClick={() =>
              confirmAction(
                "Change bucket access?",
                b.public
                  ? "Remove public access?"
                  : "Publish all files in this bucket?",
                () => {
                  b.public = !b.public;
                  audit(p, "Bucket access updated");
                },
                b.public ? "Make private" : "Make public",
              )
            }
          >
            {b.public ? "Make private" : "Make public"}
          </Button>
          <Button
            danger
            onClick={() =>
              confirmAction(
                "Delete bucket?",
                b.name + " · " + b.files.length + " objects will be deleted.",
                () => {
                  p.buckets = p.buckets.filter((x) => x !== b);
                  audit(p, "Bucket deleted");
                  go("storage", p);
                },
                "Delete",
              )
            }
          >
            Delete bucket
          </Button>
        </div>
        <FileBrowser p={p} bucket={b} />
      </>
    );
  return (
    <Panel
      title="Buckets"
      action={
        <Button
          icon={Plus}
          primary
          onClick={() =>
            show({
              title: "New bucket",
              fields: [{ label: "Name", pattern: "[a-z][a-z0-9\\-]{1,39}" }],
              body: "Private by default · HDD · Auckland",
              submit: "Create bucket",
              run: (v) => {
                if (p.buckets.some((x) => x.name === v.Name))
                  return "Name already in use.";
                p.buckets.push({ name: v.Name, public: false, files: [] });
                audit(p, "Bucket created");
                go("storage", p, v.Name);
              },
            })
          }
        >
          New bucket
        </Button>
      }
    >
      <Line
        title={"/data/objects/" + p.id}
        sub={"hc_" + p.id + " · Project JWT · /storage/v1"}
      />
      {p.buckets.map((b) => (
        <Line
          title={b.name}
          icon={<Folder />}
          sub={b.files.length + " objects"}
          key={b.name}
          onClick={() => go("storage", p, b.name)}
        >
          <Status value={b.public ? "Public" : "Private"} />
        </Line>
      ))}
    </Panel>
  );
}
