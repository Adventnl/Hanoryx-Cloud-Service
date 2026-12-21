import { ApiError, request, type ProjectPage } from "../api/client";
import { go } from "./navigation";
import { db, demoMode, notify, render, upsertProject } from "./workspace";

const session = "hc-owner";
export let sessionState: "loading" | "signed-in" | "signed-out" | "error" =
  "loading";
export let sessionError = "";

export function signedIn() {
  if (!demoMode) return sessionState === "signed-in";
  const until = sessionStorage.getItem(session);
  if (!db.installed) return false;
  if (until === null)
    sessionStorage.setItem(session, String(Date.now() + 3600000));
  return until === null || Number(until) > Date.now();
}

async function loadProjects() {
  const projects = [];
  let next: string | null = null;
  do {
    const page: ProjectPage = await request(
      "/projects" + (next ? "?after=" + encodeURIComponent(next) : ""),
      { signal: AbortSignal.timeout(20000) },
    );
    projects.push(...page.projects);
    next = page.next;
  } while (next);
  db.projects = [];
  projects.forEach(upsertProject);
  sessionState = "signed-in";
  render();
}

export async function initializeSession() {
  sessionState = "loading";
  sessionError = "";
  render();
  try {
    await loadProjects();
  } catch (error) {
    if (!expireSession(error, false)) {
      sessionState = "error";
      sessionError =
        error instanceof Error ? error.message : "Could not reach Hanoryx.";
      render();
    }
  }
}

function clearSession() {
  db.projects = [];
  db.jobs = [];
  sessionState = "signed-out";
  render();
}

export function expireSession(error: unknown, notifyOwner = true) {
  if (demoMode || !(error instanceof ApiError && error.status === 401))
    return false;
  const wasSignedIn = signedIn();
  clearSession();
  if (wasSignedIn && notifyOwner) notify("Session expired. Sign in again.");
  return true;
}

export async function logout(expired = false) {
  if (!demoMode) {
    try {
      await request("/session", { method: "DELETE" });
      clearSession();
      history.replaceState(null, "", location.pathname + location.search);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Sign out failed.");
    }
    return;
  }
  sessionStorage.setItem(session, "0");
  go(expired ? "expired" : "login");
  render();
}

export async function signIn(token?: string) {
  if (!demoMode) {
    await request("/session", {
      method: "POST",
      body: JSON.stringify({ token }),
    });
    await loadProjects();
    return;
  }
  sessionStorage.setItem(session, String(Date.now() + 3600000));
  go();
  render();
}
