import { KeyRound } from "lucide-react";
import { Button } from "../../components/Button";
import { confirmAction } from "../../components/dialogs/dialogState";
import { Head } from "../../components/Head";
import { Info, Line, Panel } from "../../components/Panel";
import type { Project } from "../../domain/types";
import { ago } from "../../domain/values";
import { go } from "../../state/navigation";
import { audit } from "../../state/operations";
import { db } from "../../state/workspace";
import { secret } from "./secretEditor";

export function SecretDetails({
  p,
  s,
}: {
  p: Project;
  s: Project["secrets"][number];
}) {
  return (
    <>
      <Head title={s.name} back={() => go("secrets", p)}>
        <Button icon={KeyRound} onClick={() => secret(p, s)}>
          Rotate
        </Button>
        <Button
          danger
          onClick={() =>
            confirmAction(
              "Delete secret?",
              "Revoke the provider key separately. Running processes may retain a copy.",
              () => {
                p.secrets = p.secrets.filter((x) => x !== s);
                audit(p, "Deleted " + s.name);
                go("secrets", p);
              },
              "Delete",
            )
          }
        >
          Delete
        </Button>
      </Head>
      <Panel title="Secret details">
        <Info
          rows={{
            Scope: p.name,
            Value: "••••••••••••",
            Version: "v" + s.version,
            Updated: ago(s.at),
            Owner: db.email,
          }}
        />
      </Panel>
      <Panel title="Runtime access">
        {p.apps.map((a) => {
          const active = s.targets.includes(a.id),
            allowed =
              a.type !== "Workers Static Assets" && a.ownership === "Owned";
          return (
            <Line
              key={a.id}
              title={a.name}
              sub={
                allowed
                  ? active
                    ? "Direct · v" + s.version
                    : "No access"
                  : "Runtime ineligible"
              }
            >
              <Button
                disabled={!allowed}
                onClick={() =>
                  confirmAction(
                    active ? "Revoke access?" : "Distribute secret?",
                    active
                      ? "Rotate provider credentials to invalidate existing copies."
                      : s.name + " → " + a.name,
                    () => {
                      s.targets = active
                        ? s.targets.filter((x) => x !== a.id)
                        : [...s.targets, a.id];
                      audit(
                        p,
                        (active ? "Revoked " : "Distributed ") +
                          s.name +
                          " · " +
                          a.name,
                      );
                    },
                    active ? "Revoke" : "Authorize",
                    active,
                  )
                }
              >
                {active ? "Revoke" : "Authorize"}
              </Button>
            </Line>
          );
        })}
        {!p.apps.length && (
          <Line
            title="Add an application"
            onClick={() => go("applications", p)}
          />
        )}
      </Panel>
    </>
  );
}
