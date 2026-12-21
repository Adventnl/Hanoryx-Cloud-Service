import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "../components/Button";
import { Head } from "../components/Head";
import { List } from "../components/List";
import { Panel } from "../components/Panel";
import { Tabs } from "../components/Tabs";
import { ProjectLine } from "../features/projects/ProjectLine";
import { newProject } from "../features/projects/projectSettings";
import { db, demoMode } from "../state/workspace";

export function Projects() {
  const [tab, set] = useState("Active");
  return (
    <>
      <Head title="Projects">
        <Button primary icon={Plus} onClick={newProject}>
          New project
        </Button>
      </Head>
      {demoMode && (
        <Tabs items={["Active", "Archived"]} value={tab} change={set} />
      )}
      <Panel>
        <List
          rows={db.projects.filter((p) => p.archived === (tab === "Archived"))}
          placeholder="Search projects"
          search={(p) => p.name + p.id + p.repo}
          empty={
            demoMode ? "No " + tab.toLowerCase() + " projects" : "No projects"
          }
        >
          {(p) => <ProjectLine p={p} key={p.id} />}
        </List>
      </Panel>
    </>
  );
}
