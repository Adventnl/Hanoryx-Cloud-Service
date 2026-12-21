import { useEffect } from "react";
import { flushSync } from "react-dom";
import { Button } from "../components/Button";
import { Overlay } from "../components/dialogs/Dialog";
import { close, getDialog } from "../components/dialogs/dialogState";
import { useCloud } from "../hooks/useCloud";
import { Login } from "../pages/Login";
import { route } from "../state/navigation";
import {
  initializeSession,
  logout,
  sessionError,
  sessionState,
  signedIn,
} from "../state/ownerSession";
import { demoMode, toast } from "../state/workspace";
import { Shell } from "./shell/Shell";

export function App() {
  useCloud();
  const authenticated = signedIn();
  useEffect(() => {
    const change = () => {
      flushSync(close);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", change);
    if (!demoMode) void initializeSession();
    const interval = demoMode
      ? setInterval(() => {
          if (!signedIn() && document.querySelector(".shell")) logout(true);
        }, 15000)
      : undefined;
    return () => {
      window.removeEventListener("hashchange", change);
      clearInterval(interval);
    };
  }, []);
  useEffect(() => {
    if (!demoMode && !authenticated && getDialog()) close();
  }, [authenticated]);
  if (!demoMode && (sessionState === "loading" || sessionState === "error")) {
    return (
      <main>
        <h1>Hanoryx Cloud</h1>
        {sessionState === "loading" ? (
          <p role="status">Connecting to Hanoryx…</p>
        ) : (
          <>
            <p role="alert">{sessionError}</p>
            <div>
              <Button onClick={initializeSession}>Retry connection</Button>
            </div>
          </>
        )}
      </main>
    );
  }
  return (
    <>
      {authenticated ? <Shell /> : <Login key={route().page} />}
      {(demoMode || authenticated) && <Overlay />}
      <div role="status" className={toast ? "toast" : ""}>
        {toast}
      </div>
    </>
  );
}
