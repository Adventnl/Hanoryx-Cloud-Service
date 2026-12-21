import { Backend } from "../live/Backend";
import { UserPlus, UserRound } from "lucide-react";
import { useState } from "react";
import { Button } from "../components/Button";
import { confirmAction } from "../components/dialogs/dialogState";
import { List } from "../components/List";
import { Info, Line, Panel } from "../components/Panel";
import { Status } from "../components/Status";
import { Tabs } from "../components/Tabs";
import type { Project } from "../domain/types";
import { appFlow, configure, invite } from "../features/auth/authActions";
import { UserDetails } from "../features/auth/UserDetails";
import { go, route } from "../state/navigation";
import { audit } from "../state/operations";
import { db, demoMode } from "../state/workspace";

export function Auth({ p }: { p: Project }) {
  return demoMode ? <DemoAuth p={p} /> : <Backend project={p} view="Users" />;
}

function DemoAuth({ p }: { p: Project }) {
  const { detail } = route(),
    user = p.users.find((u) => u.id === detail),
    a = p.auth;
  const [tab, set] = useState("Users");
  if (user) return <UserDetails p={p} user={user} />;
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
