import { Line, Panel } from "../../components/Panel";
import { go } from "../../state/navigation";
import { Inventory } from "../runtime/Inventory";

export function HostServices() {
  return (
    <>
      <Inventory />
      <Panel>
        <Line title="Managed services" onClick={() => go("applications")} />
      </Panel>
    </>
  );
}
