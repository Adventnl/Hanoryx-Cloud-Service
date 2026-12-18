import { Server } from "lucide-react";
import { Button } from "../../components/Button";
import { confirmAction } from "../../components/dialogs/dialogState";
import { Empty, Line, Panel } from "../../components/Panel";
import { Status } from "../../components/Status";
import { go } from "../../state/navigation";
import { audit } from "../../state/operations";
import { db } from "../../state/workspace";
import { chooseProject } from "../projects/chooseProject";

export function Inventory() {
  return (
    <Panel title="Discovered services">
      {db.inventory.map((a) => (
        <Line
          key={a.id}
          title={a.name}
          sub={a.type + " · port " + a.port + " · Read only"}
          icon={<Server />}
        >
          <Status value={a.state} />
          <Button
            onClick={() =>
              chooseProject((p) =>
                confirmAction(
                  "Link " + a.name + "?",
                  <p>Show this service in {p.name} with read-only access.</p>,
                  () => {
                    db.inventory = db.inventory.filter((x) => x !== a);
                    a.ownership = "Linked";
                    p.apps.push(a);
                    audit(p, "Linked " + a.name);
                    go("applications", p, a.id);
                  },
                  "Link service",
                  false,
                ),
              )
            }
          >
            Link
          </Button>
        </Line>
      ))}
      {!db.inventory.length && <Empty title="All services linked" />}
    </Panel>
  );
}
