import { demoMode } from "../state/workspace";
import { Backend } from "../live/Backend";
import { Button } from "../components/Button";
import { Clipboard } from "../components/Clipboard";
import { show } from "../components/dialogs/dialogState";
import { Info, Line, Panel } from "../components/Panel";
import { Status } from "../components/Status";
import type { Project } from "../domain/types";
import { database } from "../features/database/schema";
import { go } from "../state/navigation";
import { audit } from "../state/operations";

export function Rest({ p }: { p: Project }) {
  return demoMode ? <DemoRest p={p} /> : <Backend project={p} view="Connect" />;
}

function DemoRest({ p }: { p: Project }) {
  const base = "https://" + p.id + ".api.example/rest/v1";
  return (
    <>
      <Panel title="PostgREST" action={<Status value="Ready" />}>
        <Info
          rows={{
            Endpoint: (
              <>
                {base}
                <Clipboard text={base} />
              </>
            ),
            Database: database(p),
            Location: "Auckland, NZ",
            Authentication: "Project JWT",
            Role: p.rest.role,
            Schema: p.rest.schema,
            "Row limit": p.rest.limit,
            "Supabase SDK": "Unverified",
            Unsupported: "Realtime and edge functions",
          }}
        />
        <Line title="Access settings">
          <Button
            onClick={() =>
              show({
                title: "Access settings",
                fields: [
                  {
                    label: "Role",
                    options: ["authenticated", "anon"],
                    value: p.rest.role,
                  },
                  {
                    label: "Row limit",
                    type: "number",
                    min: 1,
                    max: 5000,
                    value: String(p.rest.limit),
                  },
                ],
                body: "Review table grants and RLS before allowing anonymous access.",
                run: (v) => {
                  p.rest.role = v.Role;
                  p.rest.limit = +v["Row limit"];
                  audit(p, "REST settings updated");
                },
              })
            }
          >
            Edit
          </Button>
        </Line>
      </Panel>
      <Panel title="Resources">
        {p.tables.map((t) => (
          <Line
            key={t.name}
            title={"GET /" + t.name}
            sub={t.rls ? "Row policies enabled" : "Row policies disabled"}
            onClick={() => go("database", p, "policies", t.name)}
          />
        ))}
        {!p.tables.length && (
          <Line title="Create a table" onClick={() => go("database", p)} />
        )}
      </Panel>
    </>
  );
}
