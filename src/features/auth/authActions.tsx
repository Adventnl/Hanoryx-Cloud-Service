import { Button } from "../../components/Button";
import { confirmAction, show } from "../../components/dialogs/dialogState";
import { Info } from "../../components/Panel";
import type { Project } from "../../domain/types";
import { id } from "../../domain/values";
import { audit } from "../../state/operations";
import { db } from "../../state/workspace";

export function invite(p: Project, owner = false) {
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

export function appFlow(p: Project, mode = "Sign in", email = "") {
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

export function configure(p: Project) {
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
