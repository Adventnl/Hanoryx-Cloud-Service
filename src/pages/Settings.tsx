import { LogOut } from "lucide-react";
import { Button } from "../components/Button";
import { confirmAction, show } from "../components/dialogs/dialogState";
import { Head } from "../components/Head";
import { Line, Panel } from "../components/Panel";
import { Select } from "../components/Select";
import { ago } from "../domain/values";
import { projectSettings } from "../features/projects/projectSettings";
import { limits } from "../features/settings/hostActions";
import { go, route } from "../state/navigation";
import { audit } from "../state/operations";
import { logout } from "../state/ownerSession";
import { db, demoMode, save } from "../state/workspace";

export function Settings() {
  const { p } = route();
  if (p)
    return (
      <>
        <Head title={p.name + " settings"} back={() => go("overview", p)} />
        {projectSettings(p)}
      </>
    );
  if (!demoMode)
    return (
      <>
        <Head title="Settings" />
        <Panel title="Owner account">
          <Line title="Management session">
            <Button icon={LogOut} onClick={() => logout()}>
              Sign out
            </Button>
          </Line>
          <Line title="Compute host" onClick={() => go("host")} />
        </Panel>
      </>
    );
  return (
    <>
      <Head title="Settings" />
      <Panel title="Owner account">
        <Line title={db.display} sub={db.email}>
          <Button
            onClick={() =>
              show({
                title: "Edit profile",
                fields: [
                  { label: "Name", value: db.display },
                  { label: "Email", value: db.email, type: "email" },
                ],
                run: (v) => {
                  if (!v.Name.trim()) return "Enter a name.";
                  db.display = v.Name;
                  db.email = v.Email;
                  audit(undefined, "Profile updated");
                },
              })
            }
          >
            Edit
          </Button>
        </Line>
        <Line title="Management session" sub="Private · Owner only">
          <Button icon={LogOut} onClick={() => logout()}>
            Sign out
          </Button>
        </Line>
      </Panel>
      <Panel title="Platform">
        <Line
          title="Host settings"
          sub="Resources, recovery and installation"
          onClick={() => go("host")}
        />
        <Line title="Resource limits" onClick={limits} />
      </Panel>
      <Panel title="Simulation">
        <Line title="Next provisioning or deployment" sub="Applies once">
          <Select
            label="Next outcome"
            value={db.failure}
            change={(v) => {
              db.failure = v;
              save();
            }}
            items={[
              "None",
              "Build failed",
              "Missing credentials",
              "Provider timeout",
              "Health check failed",
              "Disk pressure",
            ]}
          />
        </Line>
        <Line
          title="Provider status"
          sub={
            db.staleSince ? "Last sample · " + ago(db.staleSince) : "Current"
          }
        >
          <Button
            onClick={() => {
              db.staleSince = db.staleSince ? 0 : Date.now() - 2400000;
              save();
            }}
          >
            {db.staleSince ? "Restore feed" : "Pause feed"}
          </Button>
        </Line>
        <Line title="Session expiry">
          <Button onClick={() => logout(true)}>Expire session</Button>
        </Line>
        <Line
          title="Initial owner setup"
          sub="Preview setup with a new owner profile."
        >
          <Button
            onClick={() =>
              confirmAction(
                "Start owner setup?",
                "The current demo profile will be replaced after setup.",
                () => {
                  db.installed = false;
                  save();
                  sessionStorage.setItem("hc-owner", "0");
                  go("setup");
                },
                "Continue",
                false,
              )
            }
          >
            Start setup
          </Button>
        </Line>
      </Panel>
    </>
  );
}
