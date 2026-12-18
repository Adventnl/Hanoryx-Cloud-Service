import { Box, Layers, Plus } from "lucide-react";
import { close, show } from "../../components/dialogs/dialogState";
import { List } from "../../components/List";
import { Line } from "../../components/Panel";
import { newProject } from "../../features/projects/projectSettings";
import { go, route } from "../../state/navigation";
import { db } from "../../state/workspace";
import { pages } from "../navigation";

export function command() {
  const { p } = route();
  const items = [
    ...pages.map(([page, name, icon]) => ({
      name,
      icon,
      hint: "Page",
      action: () =>
        go(page, ["host", "projects"].includes(page) ? undefined : p),
    })),
    ...db.projects.map((x) => ({
      name: x.name,
      icon: Layers,
      hint: "Project",
      action: () => go("overview", x),
    })),
    ...db.projects.flatMap((x) =>
      x.apps.map((a) => ({
        name: a.name,
        icon: Box,
        hint: x.name,
        action: () => go("applications", x, a.id),
      })),
    ),
    { name: "New project", icon: Plus, hint: "Action", action: newProject },
  ];
  show({
    title: "Quick search",
    body: (
      <div className="quick">
        <List
          rows={items}
          placeholder="Search pages, projects and applications"
          search={(x) => x.name + " " + x.hint}
          limit={7}
        >
          {({ name, icon: Icon, hint, action }, i) => (
            <Line
              key={i}
              title={name}
              icon={<Icon />}
              onClick={() => {
                close();
                action();
              }}
            >
              <span className="dim">{hint}</span>
            </Line>
          )}
        </List>
      </div>
    ),
  });
}
