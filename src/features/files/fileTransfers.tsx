import { Button } from "../../components/Button";
import { Clipboard } from "../../components/Clipboard";
import { show } from "../../components/dialogs/dialogState";
import type { CloudFile, Project } from "../../domain/types";
import { id } from "../../domain/values";
import { go } from "../../state/navigation";

export function safe(name: string) {
  return name
    .split("/")
    .every(
      (x) => !!x && x !== "." && x !== ".." && /^[a-zA-Z0-9_. -]+$/.test(x),
    );
}

export function download(f: CloudFile) {
  const a = document.createElement("a");
  a.href = f.type
    ? f.body
    : URL.createObjectURL(new Blob([f.body], { type: "text/plain" }));
  a.download = f.name.split("/").pop()!;
  a.click();
  if (!f.type) window.setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function signed(p: Project, bucket: string, f: CloudFile) {
  const token = id();
  sessionStorage.setItem(
    "link-" + token,
    JSON.stringify({
      pid: p.id,
      bucket,
      file: f.name,
      modified: f.modified,
      expires: Date.now() + 300000,
    }),
  );
  const link =
    location.href.split("#")[0] +
    "#/" +
    p.id +
    "/storage/" +
    bucket +
    "/" +
    token;
  show({
    title: "Signed link",
    body: (
      <>
        <p>Expires in 5 minutes in this session.</p>
        <code>{link}</code>
        <div className="actions">
          <Clipboard text={link} />
          <Button onClick={() => go("storage", p, bucket, token)}>
            Open link
          </Button>
        </div>
      </>
    ),
  });
}
