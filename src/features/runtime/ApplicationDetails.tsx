import { useState } from "react";
import { Button } from "../../components/Button";
import { Head } from "../../components/Head";
import { Empty, Panel } from "../../components/Panel";
import { Tabs } from "../../components/Tabs";
import type { App, Project } from "../../domain/types";
import { go } from "../../state/navigation";
import { EventLog } from "../logs/EventLog";
import { ApplicationOverview } from "./ApplicationOverview";
import { ApplicationSettings } from "./ApplicationSettings";
import { newDeployment } from "./deploymentEditor";
import { ReleaseLine } from "./ReleaseLine";

export function ApplicationDetails({ p, a }: { p: Project; a: App }) {
  const [tab, set] = useState("Overview");

  const releases = p.releases.filter((x) => x.app === a.id);
  return (
    <>
      <Head title={a.name} back={() => go("applications", p)}>
        {a.rights.includes("Deploy") && (
          <Button primary onClick={() => newDeployment(p, a)}>
            Deploy
          </Button>
        )}
      </Head>
      <Tabs
        items={["Overview", "Deployments", "Logs", "Settings"]}
        value={tab}
        change={set}
      />
      {tab === "Overview" && <ApplicationOverview p={p} a={a} />}
      {tab === "Deployments" && (
        <Panel>
          {releases.length ? (
            releases.map((r) => <ReleaseLine key={r.id} r={r} p={p} />)
          ) : (
            <Empty title="No deployments" />
          )}
        </Panel>
      )}
      {tab === "Logs" && <EventLog source={a.name} />}
      {tab === "Settings" && <ApplicationSettings p={p} a={a} />}
    </>
  );
}
