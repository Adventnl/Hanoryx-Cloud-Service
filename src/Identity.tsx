import { useState } from "react";
import { UserPlus, UserRound, ArrowRight } from "lucide-react";
import { db, go, audit, render, route } from "./store";
import { id, ago, type Project } from "./model";
import {
  Button,
  Tabs,
  Line,
  Panel,
  show,
  confirmAction,
  List,
  Info,
  Status,
} from "./ui";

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
export function Brand() {
  return (
    <span className="brand">
      <img src="/mark.webp" alt="" />
      Hanoryx <span>Cloud</span>
    </span>
  );
}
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

function invite(p: Project, owner = false) {
  show({
    title: owner ? "Invite owner to " + p.name : "Invite user",
    fields: [
      {
        label: "Email",
        type: "email",
        value: owner ? db.email : "",
        readonly: owner,
      },
    ],
    body: "The recipient must accept the invitation and set an app password.",
    submit: "Invite",
    run: (v) => {
      if (p.users.some((x) => x.email === v.Email))
        return "This account already exists.";
      p.users.unshift({ id: id(), email: v.Email, status: "Invited", last: 0 });
      audit(p, "Invitation created");
    },
  });
}
function appFlow(p: Project, mode = "Sign in", email = "") {
  const register = mode === "Sign up",
    reset = mode === "Reset password",
    confirm = mode === "Confirm email",
    accept = mode === "Accept invitation";
  show({
    title: p.name + " · " + mode,
    fields: [
      {
        label: "Email",
        type: "email",
        value: email,
        readonly: confirm || accept,
      },
      ...(confirm
        ? []
        : [
            {
              label: reset || accept ? "New password" : "Password",
              type: "password",
              pattern: ".{8,}",
              hint: "At least 8 characters",
            },
          ]),
    ],
    body:
      mode === "Sign in" ? (
        <div className="actions">
          <Button onClick={() => appFlow(p, "Sign up")}>Sign up</Button>
          <Button onClick={() => appFlow(p, "Reset password")}>
            Reset password
          </Button>
        </div>
      ) : null,
    submit: mode,
    run: (v) => {
      const u = p.users.find((x) => x.email === v.Email);
      if (register) {
        if (!p.auth.registration)
          return "Registration is closed. Request an invitation.";
        if (u) return "Account unavailable.";
        p.users.unshift({
          id: id(),
          email: v.Email,
          status: "Unconfirmed",
          last: 0,
        });
        audit(p, "Confirmation requested");
        return appFlow(p, "Confirm email", v.Email);
      }
      if (!u || u.status === "Banned")
        return "Unable to access this app account.";
      if (reset) {
        if (!p.auth.verified) return "Email delivery is unavailable.";
        return confirmAction(
          "Check your email",
          "Open the reset link for " + u.email,
          () => {
            u.status = "Active";
            audit(p, "App password reset");
          },
          "Open reset link",
          false,
        );
      }
      if (!accept && !confirm && !["Active", "Revoked"].includes(u.status))
        return "Finish confirming your account first.";
      u.status = "Active";
      u.last = Date.now();
      audit(p, "App sign-in · " + p.name);
      show({
        title: p.name,
        body: (
          <Info
            rows={{
              Account: u.email,
              Session: "Application only",
              Issuer: p.id,
              Expires: "In 1 hour",
            }}
          />
        ),
      });
    },
  });
}
function configure(p: Project) {
  const a = p.auth;
  show({
    title: "Authentication settings",
    fields: [
      { label: "Site URL", type: "url", value: a.site },
      { label: "Redirect URL", type: "url", value: a.redirect },
      { label: "Sender", type: "email", value: a.sender },
      {
        label: "Requests per minute",
        type: "number",
        min: 1,
        max: 120,
        value: String(a.limit),
      },
    ],
    run: (v) => {
      if (
        !v["Site URL"].startsWith("https://") ||
        !v["Redirect URL"].startsWith("https://")
      )
        return "Use HTTPS addresses.";
      Object.assign(a, {
        site: v["Site URL"],
        redirect: v["Redirect URL"],
        sender: v.Sender,
        limit: +v["Requests per minute"],
        verified: false,
        registration: false,
      });
      audit(p, "Settings updated · Verify email delivery");
    },
  });
}
export function Auth({ p }: { p: Project }) {
  const { detail } = route(),
    user = p.users.find((u) => u.id === detail),
    a = p.auth;
  const [tab, set] = useState("Users");
  if (user) {
    const banned = user.status === "Banned";
    return (
      <Panel
        title={user.email}
        action={<Button onClick={() => go("auth", p)}>All users</Button>}
      >
        <Info
          rows={{
            ID: user.id,
            Status: user.status,
            Issuer: p.id,
            "Last login": user.last ? ago(user.last) : "Never",
          }}
        />
        <div className="actions pad">
          {["Invited", "Unconfirmed"].includes(user.status) && (
            <Button
              primary
              onClick={() =>
                appFlow(
                  p,
                  user.status === "Invited"
                    ? "Accept invitation"
                    : "Confirm email",
                  user.email,
                )
              }
            >
              Open email link
            </Button>
          )}
          <Button
            disabled={!a.verified || banned}
            onClick={() => appFlow(p, "Reset password", user.email)}
          >
            Reset password
          </Button>
          <Button
            onClick={() =>
              confirmAction(
                "Revoke sessions?",
                user.email,
                () => {
                  user.status = "Revoked";
                  audit(p, "Sessions revoked");
                },
                "Revoke",
              )
            }
          >
            Revoke sessions
          </Button>
          <Button
            onClick={() => {
              user.status = banned ? "Active" : "Banned";
              audit(p, "Account " + user.status);
            }}
          >
            {banned ? "Unban" : "Ban"}
          </Button>
          <Button
            danger
            onClick={() =>
              confirmAction(
                "Delete user?",
                user.email,
                () => {
                  p.users = p.users.filter((x) => x !== user);
                  audit(p, "User deleted");
                  go("auth", p);
                },
                "Delete",
              )
            }
          >
            Delete
          </Button>
        </div>
      </Panel>
    );
  }
  return (
    <>
      <Tabs
        items={["Users", "Registration", "Configuration"]}
        value={tab}
        change={set}
      />
      {tab === "Users" && (
        <Panel
          title={"Users (" + p.users.length + ")"}
          action={
            <div className="actions">
              <Button onClick={() => appFlow(p)}>App sign-in</Button>
              <Button primary icon={UserPlus} onClick={() => invite(p)}>
                Invite user
              </Button>
            </div>
          }
        >
          {!p.users.some((u) => u.email === db.email) && (
            <Line title="Owner membership" sub="Separate app account">
              <Button onClick={() => invite(p, true)}>Invite myself</Button>
            </Line>
          )}
          <List
            rows={p.users}
            search={(u) => u.email + u.id}
            placeholder="Search users"
            empty="No users"
          >
            {(u) => (
              <Line
                key={u.id}
                icon={<UserRound />}
                title={u.email}
                sub={u.id}
                onClick={() => go("auth", p, u.id)}
              >
                <Status value={u.status} />
              </Line>
            )}
          </List>
        </Panel>
      )}
      {tab === "Registration" && (
        <Panel title="Registration">
          <Line
            title="Public sign-up"
            sub={a.registration ? "Open" : "Invite only"}
          >
            <Button
              disabled={!a.verified}
              onClick={() =>
                confirmAction(
                  a.registration
                    ? "Close registration?"
                    : "Allow public registration?",
                  a.site,
                  () => {
                    a.registration = !a.registration;
                    audit(p, "Registration updated");
                  },
                  a.registration ? "Close registration" : "Enable",
                  !a.registration,
                )
              }
            >
              {a.registration ? "Disable" : "Enable"}
            </Button>
          </Line>
          <Line
            title="Email confirmation and reset"
            sub={
              a.verified
                ? "Delivery verified"
                : a.sender
                  ? "Verify delivery to enable public sign-up."
                  : "Configure an email sender first."
            }
          >
            {!a.sender ? (
              <Button onClick={() => configure(p)}>Configure</Button>
            ) : (
              <Button
                onClick={() => {
                  a.verified = true;
                  audit(p, "Confirmation and reset checks passed");
                }}
              >
                Verify delivery
              </Button>
            )}
          </Line>
          <Line title="Rate limit" sub={a.limit + " requests / min"}>
            <Button onClick={() => configure(p)}>Edit</Button>
          </Line>
        </Panel>
      )}
      {tab === "Configuration" && (
        <Panel
          title="Identity provider"
          action={<Button onClick={() => configure(p)}>Edit</Button>}
        >
          <Info
            rows={{
              "Site URL": a.site,
              Redirect: a.redirect,
              Sender: a.sender || "Unset",
              Issuer: "https://" + p.id + ".api.example/auth/v1",
              Audience: "authenticated",
              Location: "Auckland, NZ",
              Proxy: "Trusted gateway",
              TTL: "1 hour",
            }}
          />
          <Line title={"Signing key · v" + a.signing}>
            <Button
              onClick={() =>
                confirmAction(
                  "Rotate signing key?",
                  "Clients may need to sign in again.",
                  () => {
                    a.signing++;
                    audit(p, "Signing key rotated");
                  },
                  "Rotate",
                )
              }
            >
              Rotate
            </Button>
          </Line>
        </Panel>
      )}
    </>
  );
}
