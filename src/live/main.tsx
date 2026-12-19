import "@fontsource-variable/space-grotesk";
import { ArrowRight } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { Brand } from "../components/Brand";
import { LoginArt } from "../components/LoginArt";
import { Button } from "../components/Button";
import { ApiError, request, type CreatedProject, type Project, type ProjectPage } from "./api";
import "../styles/base.css";
import "../styles/components/buttons.css";
import {Backend} from "./Backend";
import "../styles/features/login.css";
import "./live.css";

function Dashboard() {
  const [page, setPage] = useState<ProjectPage>();
  const [signedOut, setSignedOut] = useState(false);
  const [selected, select] = useState<Project>();
  const [created, setCreated] = useState<CreatedProject>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const pending = useRef<{ name: string; key: string }>(undefined);
  function fail(error: unknown) {
    if (error instanceof ApiError && error.status === 401) {
      setSignedOut(true);
      setPage(undefined);
      select(undefined);
      setCreated(undefined);
    }
    setMessage(error instanceof Error ? error.message : "Connection unavailable. Try again.");
  }

  async function reload() {
    setPage(await request<ProjectPage>("/projects"));
    setSignedOut(false);
  }

  useEffect(() => {
    reload().catch((error: unknown) => {
      if (error instanceof ApiError && error.status === 401) setSignedOut(true);
      else fail(error);
    });
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const signingIn = signedOut;
    setBusy(true);
    setMessage("");
    try {
      if (signingIn) {
        await request("/session", { method: "POST", body: JSON.stringify({ token: values.get("token") }) });
        form.reset();
        await reload();
        return;
      }
      const name = String(values.get("name")).trim();
      if (pending.current?.name !== name) pending.current = { name, key: crypto.randomUUID() };
      const result = await request<CreatedProject>("/projects", {
        method: "POST",
        body: JSON.stringify({ name }),
        headers: { "idempotency-key": pending.current.key },
      });
      pending.current = undefined;
      form.reset();
      select(result.project);
      setCreated(result);
      await reload();
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    setMessage("");
    try {
      await request("/session", { method: "DELETE" });
      setSignedOut(true);
      setPage(undefined);
      select(undefined);
      setCreated(undefined);
      pending.current = undefined;
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  }

  async function more() {
    if (!page?.next) return;
    setBusy(true);
    setMessage("");
    try {
      const next = await request<ProjectPage>(`/projects?after=${encodeURIComponent(page.next)}`);
      setPage({ projects: [...page.projects, ...next.projects], next: next.next });
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  }

  if (signedOut) {
    return (
      <main className="login live-login">
        <LoginArt />
        <div className="loginMain">
          <form className="live-form" onSubmit={submit}>
            <Brand />
            <h1>Sign in</h1>
            <label>Owner token <input name="token" type="password" autoComplete="current-password" required maxLength={64} /></label>
            {message && <p role="alert">{message}</p>}
            <Button type="submit" primary disabled={busy}>Sign in <ArrowRight size={16} /></Button>
          </form>
        </div>
      </main>
    );
  }

  return (
    <div className="live-console">
      <header className="live-header">
        <Brand />
        {page && <Button onClick={signOut} disabled={busy}>Sign out</Button>}
      </header>
      <main className="live-main">
        {message && <p className="live-error" role="alert">{message}</p>}
        {!signedOut && !page && (
          message
            ? <Button onClick={() => { setMessage(""); reload().catch(fail); }}>Retry</Button>
            : <p role="status">Loading projects…</p>
        )}
        {page && (
          <>
            <h1>Projects</h1>
            <div className="live-workspace">
              <section aria-label="Project list">
                {page.projects.length === 0 && <p>No projects yet.</p>}
                <ul className="live-list">
                  {page.projects.map((project) => (
                    <li key={project.id}>
                      <Button aria-pressed={selected?.id === project.id} onClick={() => select(project)}>
                        {project.name}
                      </Button>
                    </li>
                  ))}
                </ul>
                {page.next && <Button disabled={busy} onClick={more}>Load more</Button>}
              </section>
              <form className="live-form" onSubmit={submit}>
                <h2>New project</h2>
                <label>Name <input name="name" required maxLength={80} /></label>
                <Button type="submit" primary disabled={busy}>Create project</Button>
              </form>
            </div>
            {selected && (
              <section className="live-project" aria-label="Project details">
                <h2>{selected.name}</h2>

                <dl>
                  <dt>Project ID</dt><dd><code>{selected.id}</code></dd>
                  {created?.project.id === selected.id && (
                    <><dt>Operation</dt><dd><code>{created.operation.id}</code> · Completed</dd></>
                  )}
                </dl>
                <Backend key={selected.id} project={selected} onExpired={fail} />
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Dashboard />);
