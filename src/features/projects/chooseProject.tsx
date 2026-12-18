import { close, show } from "../../components/dialogs/dialogState";
import { List } from "../../components/List";
import { Line } from "../../components/Panel";
import type { Project } from "../../domain/types";
import { route } from "../../state/navigation";
import { db } from "../../state/workspace";

export function chooseProject(action: (p: Project) => void) {
  const { p } = route();
  if (p) return action(p);
  show({
    title: "Select project",
    body: (
      <List
        rows={db.projects.filter((p) => !p.archived)}
        search={(p) => p.name}
        empty="Create a project first"
      >
        {(p) => (
          <Line
            key={p.id}
            title={p.name}
            onClick={() => {
              close();
              action(p);
            }}
          />
        )}
      </List>
    ),
  });
}
