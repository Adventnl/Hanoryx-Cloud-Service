import { Plus } from "lucide-react";
import { Line, Panel } from "../../components/Panel";
import { Status } from "../../components/Status";
import { features } from "../../domain/constants";
import type { Project } from "../../domain/types";
import { go } from "../../state/navigation";
import { destinations, enable, specs } from "./capabilityActions";

export function Capabilities({ p }: { p: Project }) {
  return (
    <Panel title="Capabilities">
      {features.map((f) => {
        const state = p.caps[f],
          Icon = specs[f][2];
        return (
          <Line
            key={f}
            icon={<Icon />}
            title={f}
            sub={specs[f][0]}
            onClick={() => (state ? go(destinations[f], p) : enable(p, f))}
          >
            {state ? <Status value={state} /> : <Plus size={16} />}
          </Line>
        );
      })}
    </Panel>
  );
}
