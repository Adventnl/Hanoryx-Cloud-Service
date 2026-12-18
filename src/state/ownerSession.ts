import { go } from "./navigation";
import { db, render } from "./workspace";

const session = "hc-owner";

export function signedIn() {
  const until = sessionStorage.getItem(session);
  if (!db.installed) return false;
  if (until === null)
    sessionStorage.setItem(session, String(Date.now() + 3600000));
  return until === null || Number(until) > Date.now();
}

export function logout(expired = false) {
  sessionStorage.setItem(session, "0");
  go(expired ? "expired" : "login");
  render();
}

export function signIn() {
  sessionStorage.setItem(session, String(Date.now() + 3600000));
  go();
  render();
}
