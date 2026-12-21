import { useState, type FormEvent } from "react";
import { Button } from "../components/Button";
import { Empty, Line } from "../components/Panel";
import { Status } from "../components/Status";

export type Site = {
  active: string | null;
  previous: string | null;
  url: string;
  files: string[] | null;
  secrets: Record<string, number>;
  updated: number;
};

export async function siteFiles(list: File[]) {
  if (
    list.length > 100 ||
    list.reduce((n, file) => n + file.size, 0) > 1_500_000
  )
    throw Error("Select up to 100 text files totaling 1.5 MB.");
  const paths = list.map((file) =>
    file.webkitRelativePath
      ? file.webkitRelativePath.split("/").slice(1).join("/")
      : file.name,
  );
  if (new Set(paths).size !== paths.length)
    throw Error("Use unique file paths.");
  const unsupported = paths.find(
    (path) => !/\.(html|js|css|mjs|svg|json|txt)$/.test(path),
  );
  if (unsupported) throw Error("Unsupported site file: " + unsupported);
  const batch = Object.fromEntries(
    await Promise.all(
      list.map(async (file, index) => [paths[index], await file.text()]),
    ),
  );
  return batch;
}

export function Website({
  site,
  view,
  change,
  busy,
}: {
  site: Site;
  view: string;
  change: (
    action: string,
    params?: Record<string, unknown>,
  ) => Promise<boolean>;
  busy: boolean;
}) {
  const [html, setHtml] = useState("");
  const [files, setFiles] = useState<Record<string, string>>({});
  const [issue, setIssue] = useState("");
  const [reading, setReading] = useState(false);

  async function secret(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const saved = await change(
      "set_secret",
      Object.fromEntries(new FormData(form)),
    );
    if (saved) form.reset();
  }

  async function upload(list: File[]) {
    setIssue("");
    setReading(true);
    try {
      const batch = await siteFiles(list);
      if (batch["index.html"] !== undefined) {
        setHtml(batch["index.html"]);
        delete batch["index.html"];
      }
      setFiles(batch);
    } catch (error) {
      setIssue(
        error instanceof Error
          ? error.message
          : "Could not read the site files.",
      );
    } finally {
      setReading(false);
    }
  }

  if (view === "Files") {
    return site.files?.length ? (
      site.files.map((name) => <Line key={name} title={name} />)
    ) : (
      <Empty title="No deployed files" />
    );
  }

  return (
    <>
      {view !== "Secrets" && (
        <>
          <Line
            title="Private site"
            sub={
              site.active
                ? "Release " + site.active
                : "Deploy an index.html to create a preview"
            }
          >
            <Status value={site.active ? "Ready" : "Offline"} />
          </Line>
          {site.active && (
            <div className="actions">
              <a
                className="btn"
                target="_blank"
                rel="noreferrer"
                href={site.url}
              >
                Open private preview
              </a>
              {(view === "Website" || view === "SiteControls") && (
                <Button
                  disabled={busy}
                  onClick={() => {
                    if (confirm("Take the site offline?"))
                      void change("unpublish");
                  }}
                >
                  Take offline
                </Button>
              )}
            </div>
          )}
          {(view === "Website" || view === "SiteControls") && site.previous && (
            <div className="actions">
              <Button
                disabled={busy}
                onClick={() => {
                  if (confirm("Restore release " + site.previous + "?"))
                    void change("rollback");
                }}
              >
                Restore previous
              </Button>
            </div>
          )}
          <p>
            Forward port 7483 and use <code>preview</code> with{" "}
            <code>SITE_PASSWORD</code> to open the preview.
          </p>
        </>
      )}
      {(view === "Secrets" ||
        (view === "Website" && !site.secrets.SITE_PASSWORD)) && (
        <form className="form" onSubmit={secret}>
          <label>
            Secret name
            <input
              required
              defaultValue="SITE_PASSWORD"
              name="name"
              maxLength={48}
              pattern="[A-Z0-9_]+"
            />
          </label>
          <label>
            Value
            <input
              required
              name="value"
              type="password"
              autoComplete="new-password"
            />
          </label>
          <div className="actions">
            <Button type="submit" disabled={busy}>
              Save secret
            </Button>
          </div>
        </form>
      )}
      {view === "Secrets" &&
        Object.entries(site.secrets).map(([name, version]) => (
          <Line key={name} title={name} sub={"Version " + version} />
        ))}
      {view === "Website" && (
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault();
            if (
              !busy &&
              !reading &&
              !issue &&
              site.secrets.SITE_PASSWORD &&
              html.trim()
            )
              void change("deploy", {
                files: { ...files, "index.html": html },
              });
          }}
        >
          <label>
            Site files
            <input
              type="file"
              accept=".html,.js,.css,.mjs,.svg,.json,.txt"
              multiple
              disabled={reading || busy}
              onChange={(event) =>
                void upload(Array.from(event.target.files ?? []))
              }
            />
          </label>
          <label>
            Site folder
            <input
              type="file"
              ref={(input) => {
                if (input) input.webkitdirectory = true;
              }}
              disabled={reading || busy}
              onChange={(event) =>
                void upload(Array.from(event.target.files ?? []))
              }
            />
            <small>Use a folder with index.html and text assets.</small>
          </label>
          {issue && <p role="alert">{issue}</p>}
          <label>
            index.html
            <textarea
              value={html}
              spellCheck={false}
              onChange={(event) => setHtml(event.target.value)}
            />
          </label>
          <div className="actions">
            <Button
              primary
              type="submit"
              disabled={
                busy ||
                reading ||
                !!issue ||
                !site.secrets.SITE_PASSWORD ||
                !html.trim()
              }
            >
              Deploy privately
            </Button>
          </div>
        </form>
      )}
    </>
  );
}
