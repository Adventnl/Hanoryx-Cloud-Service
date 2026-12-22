import { useEffect, useRef, useState } from "react";
import { request } from "../api/client";
import { Button } from "../components/Button";
import { Panel, Line } from "../components/Panel";
import type { Project } from "../domain/types";
import { expireSession } from "../state/ownerSession";
import { scoped } from "./workload";
import type { Site } from "./Website";

type FileRecord = { path: string; size: number; sha256: string };
type Session = {
  id: string;
  files: FileRecord[];
  offsets: number[];
  verified: boolean;
  expected: string | null;
  created: number;
};
const complete = (s: Session) =>
  s.files.every((f, i) => f.size === s.offsets[i]);
const total = (sizes: number[]) => sizes.reduce((a, b) => a + b, 0);

async function manifest(files: File[]) {
  if (
    !files.length ||
    files.length > 256 ||
    total(files.map((f) => f.size)) > 128 * 1024 ** 2
  )
    throw Error("Choose 1–256 files up to 128 MiB total.");
  const rows: FileRecord[] = [];
  for (const file of files) {
    const path = file.webkitRelativePath
      ? file.webkitRelativePath.split("/").slice(1).join("/")
      : file.name;
    if (
      path.length > 160 ||
      !/^(?:[\w-][\w.-]*\/)*[\w-][\w.-]*\.(html|css|js|mjs|json|svg|txt|png|ico|jpg|jpeg|gif|webp|avif|woff2|wasm|pdf|mp4|bin)$/.test(
        path,
      ) ||
      rows.some((r) => r.path === path)
    )
      throw Error("Unsupported or duplicate path · " + path);
    if (file.size > 32 * 1024 ** 2)
      throw Error("File exceeds 32 MiB · " + path);
    const digest = await crypto.subtle.digest(
      "SHA-256",
      await file.arrayBuffer(),
    );
    rows.push({
      path,
      size: file.size,
      sha256: Array.from(new Uint8Array(digest), (n) =>
        n.toString(16).padStart(2, "0"),
      ).join(""),
    });
  }
  if (!rows.some((f) => f.path === "index.html" && f.size))
    throw Error("Include a non-empty index.html at the root.");
  return rows;
}
export function UploadCenter({
  p,
  target,
  site,
  refresh,
}: {
  p: Project;
  target: string;
  site: Site;
  refresh: () => Promise<void>;
}) {
  const [rows, setRows] = useState<Session[]>([]);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const paused = useRef(false);
  const act = <T,>(action: string, params = {}) =>
    scoped<T>(p, target, action, params);
  const reload = async () => setRows(await act<Session[]>("uploads"));
  function fail(e: unknown) {
    if (!expireSession(e))
      setError(e instanceof Error ? e.message : "Transfer failed.");
  }
  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await task();
    } catch (e) {
      fail(e);
      setStatus("");
    } finally {
      await reload().catch(fail);
      setBusy(false);
    }
  }
  useEffect(() => {
    void reload().catch(fail);
    return () => {
      paused.current = true;
    };
  }, []);
  function send(list: File[]) {
    void run(async () => {
      paused.current = false;
      setStatus("Checking paths and SHA-256…");
      const files = list.sort((a, b) =>
        (a.webkitRelativePath || a.name).localeCompare(
          b.webkitRelativePath || b.name,
        ),
      );
      const records = await manifest(files);
      if (paused.current) return;
      const session = await act<Session>("upload", {
        files: records,
        expected: site.active,
      });
      const bytes = total(records.map((r) => r.size));
      for (const [i, file] of files.entries()) {
        while (session.offsets[i] < file.size) {
          if (paused.current) {
            setStatus("Paused. Select the same files to resume.");
            return;
          }
          const start = session.offsets[i];
          setStatus(
            records[i].path +
              " · " +
              Math.floor((total(session.offsets) * 100) / bytes) +
              "%",
          );
          const { offset } = await request<{ offset: number }>(
            `/projects/${p.id}/uploads/${target}/${session.id}/${i}/${start}`,
            {
              method: "PUT",
              headers: { "content-type": "application/octet-stream" },
              body: file.slice(start, start + 1048576),
            },
          );
          session.offsets[i] = offset;
        }
      }
      setStatus("Transferred. Review the files before publishing.");
    });
  }
  return (
    <Panel title="Upload center">
      <div
        className="setupBody"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          send(Array.from(e.dataTransfer.files));
        }}
      >
        <p>
          Drop files here or select a folder with index.html. Include up to 256
          files, 32 MiB each and 128 MiB total. Select the same files to resume
          within 24 hours.
        </p>
        <label>
          Site folder
          <input
            type="file"
            multiple
            {...{ webkitdirectory: "" }}
            disabled={busy}
            onChange={(e) => {
              send(Array.from(e.target.files || []));
              e.target.value = "";
            }}
          />
        </label>
        <label>
          Individual assets
          <input
            type="file"
            multiple
            disabled={busy}
            onChange={(e) => {
              send(Array.from(e.target.files || []));
              e.target.value = "";
            }}
          />
        </label>
        {busy && (
          <Button onClick={() => (paused.current = true)}>
            Pause transfer
          </Button>
        )}
        {status && <p role="status">{status}</p>}
        {error && <p role="alert">{error}</p>}
        {!site.secrets.SITE_PASSWORD && (
          <p>
            Save a private preview password under Secrets before publishing.
          </p>
        )}
        {rows.map((row) => (
          <details key={row.id} open={!row.verified}>
            <summary>
              {row.id === site.active
                ? "Active"
                : row.verified
                  ? "Verified"
                  : complete(row)
                    ? "Ready for review"
                    : "Incomplete"}{" "}
              · {row.files.length} files · {total(row.offsets).toLocaleString()}{" "}
              bytes · {new Date(1000 * row.created).toLocaleString()}
            </summary>
            <div className="live-scroll">
              {row.files.map((f, i) => (
                <Line
                  key={f.path}
                  title={f.path}
                  sub={
                    row.offsets[i] + " / " + f.size + " B · SHA-256 " + f.sha256
                  }
                />
              ))}
            </div>
            {row.verified &&
              row.id !== site.active &&
              row.id !== site.previous && (
                <Button
                  disabled={busy}
                  danger
                  onClick={() => {
                    if (
                      confirm(
                        "Permanently delete this inactive artifact and all its files?",
                      )
                    )
                      void run(async () => {
                        await act("delete_artifact", { upload: row.id });
                      });
                  }}
                >
                  Delete inactive artifact
                </Button>
              )}
            {!row.verified && (
              <Button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await act("cancel_upload", { upload: row.id });
                  })
                }
              >
                Cancel upload
              </Button>
            )}
            {row.id !== site.active &&
              complete(row) &&
              (row.expected === site.active ? (
                <>
                  <p>
                    Verify every file and preview privately. This replaces{" "}
                    {site.active || "the empty site"} and retains the last
                    release for rollback.
                  </p>
                  <Button
                    primary
                    disabled={busy || !site.secrets.SITE_PASSWORD}
                    onClick={() =>
                      run(async () => {
                        setStatus("Verifying release…");
                        await act("publish", { upload: row.id });
                        await refresh();
                        setStatus("Published privately.");
                      })
                    }
                  >
                    Verify and publish
                  </Button>
                </>
              ) : (
                <p>
                  Site changed since upload. Select the folder again to review a
                  new release.
                </p>
              ))}
          </details>
        ))}
      </div>
    </Panel>
  );
}
