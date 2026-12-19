import { useState, type FormEvent } from "react";
import { Button } from "../components/Button";
export type Site = {
  active: string | null;
  previous: string | null;
  url: string;
  files: string[] | null;
  secrets: Record<string, number>;
  updated: number;
};
export function Website({
  site,
  change,
  busy,
}: {
  site: Site;
  change: (action: string, params?: Record<string, unknown>) => void;
  busy: boolean;
}) {
  const [html, setHtml] = useState("");
  const [files, setFiles] = useState<Record<string, string>>({});
  const [issue, setIssue] = useState("");
  function secret(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    change("set_secret", Object.fromEntries(new FormData(event.currentTarget)));
    event.currentTarget.reset();
  }
  async function upload(list: File[]) {
    setIssue("");
    try {
      if (list.reduce((n, f) => n + f.size, 0) > 1500000)
        throw Error("Select up to 1.5 MB.");
      const batch = Object.fromEntries(
        await Promise.all(
          list.map(async (file) => [file.name, await file.text()]),
        ),
      );
      if (batch["index.html"] !== undefined) {
        setHtml(batch["index.html"]);
        delete batch["index.html"];
      }
      setFiles(batch);
    } catch (e) {
      setIssue(e instanceof Error ? e.message : "Read failed");
    }
  }
  return (
    <>
      <div className="live-service">
        <div>
          <strong>Private site · Hanoryx</strong>
          {site.active ? (
            <>
              <small>Release {site.active}</small>
              <a target="_blank" rel="noreferrer" href={site.url}>
                {site.url}
              </a>
              <p>{site.files?.join(" · ")}</p>
            </>
          ) : (
            <small>Offline</small>
          )}
        </div>
        <div>
          {site.previous && (
            <Button
              disabled={busy}
              onClick={() => {
                if (confirm("Activate " + site.previous + "?"))
                  change("rollback");
              }}
            >
              Restore previous
            </Button>
          )}
          {site.active && (
            <Button
              disabled={busy}
              onClick={() => {
                if (confirm("Take the site offline?")) change("unpublish");
              }}
            >
              Take offline
            </Button>
          )}
        </div>
      </div>
      <p>
        Forward port 7483 and sign in as <code>preview</code> with
        SITE_PASSWORD.
      </p>
      <form className="live-form" onSubmit={secret}>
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
        <Button type="submit" disabled={busy}>
          Save secret
        </Button>
        {Object.entries(site.secrets).map(([name, version]) => (
          <small key={name}>
            {name} · v{version}
          </small>
        ))}
      </form>
      <label>
        Site files{" "}
        <input
          type="file"
          accept=".html,.js,.css,.mjs,.svg,.json,.txt"
          multiple
          onChange={(e) => upload(Array.from(e.target.files ?? []))}
        />
      </label>
      {issue && <p role="alert">{issue}</p>}
      <label>
        index.html
        <textarea
          value={html}
          spellCheck={false}
          onChange={(e) => setHtml(e.target.value)}
        />
      </label>
      <Button
        primary
        disabled={
          busy || !!issue || !site.secrets.SITE_PASSWORD || !html.trim()
        }
        onClick={() =>
          change("deploy", { files: { ...files, "index.html": html } })
        }
      >
        Deploy privately
      </Button>
    </>
  );
}
