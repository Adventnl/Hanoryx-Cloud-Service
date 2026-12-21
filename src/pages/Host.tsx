import { ProjectBackend } from "../live/ProjectBackend";
import { demoMode } from "../state/workspace";
import { useState } from "react";
import { Head } from "../components/Head";
import { Status } from "../components/Status";
import { Tabs } from "../components/Tabs";
import { HostInstallation } from "../features/host/HostInstallation";
import { HostRecovery } from "../features/host/HostRecovery";
import { HostResources } from "../features/host/HostResources";
import { HostServices } from "../features/host/HostServices";

export function Host() {
  return demoMode ? (
    <DemoHost />
  ) : (
    <>
      <Head title="Server" />
      <ProjectBackend view="Disks" />
    </>
  );
}

function DemoHost() {
  const [tab, set] = useState("Resources");
  return (
    <>
      <Head title="hanoryx-server">
        <Status value="Online" />
      </Head>
      <Tabs
        items={["Resources", "Services", "Recovery", "Installation"]}
        value={tab}
        change={set}
      />
      {tab === "Resources" && <HostResources />}
      {tab === "Services" && <HostServices />}
      {tab === "Recovery" && <HostRecovery />}
      {tab === "Installation" && <HostInstallation />}
    </>
  );
}
