import { useEffect } from "react";
import { flushSync } from "react-dom";
import { Overlay } from "../components/dialogs/Dialog";
import { close } from "../components/dialogs/dialogState";
import { useCloud } from "../hooks/useCloud";
import { Login } from "../pages/Login";
import { route } from "../state/navigation";
import { logout, signedIn } from "../state/ownerSession";
import { toast } from "../state/workspace";
import { Shell } from "./shell/Shell";

export function App() {
  useCloud();
  useEffect(() => {
    const change = () => {
      flushSync(close);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", change);
    const interval = setInterval(() => {
      if (!signedIn() && document.querySelector(".shell")) logout(true);
    }, 15000);
    return () => {
      window.removeEventListener("hashchange", change);
      clearInterval(interval);
    };
  }, []);
  return (
    <>
      {signedIn() ? <Shell /> : <Login key={route().page} />}
      <Overlay />
      <div role="status" className={toast ? "toast" : ""}>
        {toast}
      </div>
    </>
  );
}
