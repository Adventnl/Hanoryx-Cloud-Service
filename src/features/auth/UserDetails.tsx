import { Button } from "../../components/Button";
import { confirmAction } from "../../components/dialogs/dialogState";
import { Info, Panel } from "../../components/Panel";
import type { Project } from "../../domain/types";
import { ago } from "../../domain/values";
import { go } from "../../state/navigation";
import { audit } from "../../state/operations";
import { appFlow } from "./authActions";

export function UserDetails({
  p,
  user,
}: {
  p: Project;
  user: Project["users"][number];
}) {
  const a = p.auth;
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
