import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { Brand } from "../components/Brand";
import { Button } from "../components/Button";
import { go, route } from "../state/navigation";
import { audit } from "../state/operations";
import { logout, signIn } from "../state/ownerSession";
import { db } from "../state/workspace";

export function Login() {
  const { page } = route();
  const [error, fail] = useState("");
  const setup = !db.installed,
    recover = page === "recover",
    reset = page === "reset",
    verify = page === "verify",
    expired = page === "expired";
  const title = setup
    ? "Set up owner"
    : recover
      ? "Recover access"
      : reset
        ? "New password"
        : verify
          ? "Check your email"
          : expired
            ? "Session expired"
            : "Sign in";
  const submit = setup
    ? "Create owner"
    : recover
      ? "Send recovery link"
      : reset
        ? "Update password"
        : verify
          ? "Open recovery link"
          : "Sign in";
  return (
    <div className="login">
      <div className="loginArt">
        <Brand />
        <svg viewBox="0 0 700 800" preserveAspectRatio="xMidYMid slice">
          {Array.from({ length: 54 }, (_, i) => (
            <path
              key={i}
              d={
                "M-50 " +
                (690 + i * 8) +
                "L230 " +
                (410 + i * 8) +
                "H375L800 " +
                (-15 + i * 8)
              }
              stroke="white"
              strokeOpacity={0.2 + i * 0.011}
              strokeWidth={1 + i * 0.044}
              fill="none"
            />
          ))}
        </svg>
      </div>
      <div className="loginMain">
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            if (!setup && !reset && !verify && data.get("email") !== db.email)
              return fail("Use the owner email for this installation.");
            if (recover) {
              sessionStorage.setItem(
                "hc-recovery",
                String(Date.now() + 600000),
              );
              return go("verify");
            }
            if (verify || reset) {
              if (Number(sessionStorage.getItem("hc-recovery")) <= Date.now())
                return fail("Link expired. Request another recovery link.");
              if (verify) return go("reset");
              sessionStorage.removeItem("hc-recovery");
              audit(undefined, "Owner password reset");
              return logout();
            }
            if (setup) {
              db.email = String(data.get("email"));
              db.display = String(data.get("name"));
              db.installed = true;
              audit(undefined, "Owner initialized");
            }
            signIn();
          }}
        >
          <Brand />
          <h1>{title}</h1>
          {verify ? (
            <p>Recovery link for {db.email} · valid for 10 minutes</p>
          ) : (
            <>
              {setup && (
                <label>
                  Name
                  <input name="name" required maxLength={50} />
                </label>
              )}
              {!reset && (
                <label>
                  Email
                  <input
                    name="email"
                    type="email"
                    defaultValue={db.email}
                    required
                  />
                </label>
              )}
              {!recover && (
                <label>
                  Password
                  <input
                    name="password"
                    placeholder="At least 8 characters"
                    type="password"
                    minLength={8}
                    autoComplete="off"
                    required
                  />
                </label>
              )}
            </>
          )}
          {error && <span role="alert">{error}</span>}
          <Button primary type="submit">
            {submit}
            <ArrowRight size={16} />
          </Button>
          {verify || reset || recover ? (
            <button type="button" onClick={() => go("login")}>
              Back to sign in
            </button>
          ) : (
            !setup && (
              <>
                <button type="button" onClick={() => go("recover")}>
                  Forgot password?
                </button>
                <button type="button" className="link" onClick={signIn}>
                  Explore demo
                </button>
              </>
            )
          )}
        </form>
      </div>
    </div>
  );
}
