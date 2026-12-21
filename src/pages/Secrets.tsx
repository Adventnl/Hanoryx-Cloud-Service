import { ProjectBackend } from "../live/ProjectBackend";
import { demoMode } from "../state/workspace";
import { KeyRound, Plus } from "lucide-react";
import { Button } from "../components/Button";
import { Head } from "../components/Head";
import { List } from "../components/List";
import { Line, Panel } from "../components/Panel";
import { ago } from "../domain/values";
import { chooseProject } from "../features/projects/chooseProject";
import { SecretDetails } from "../features/secrets/SecretDetails";
import { secret } from "../features/secrets/secretEditor";
import { go, route } from "../state/navigation";

export function Secrets() {
  return demoMode ? (
    <DemoSecrets />
  ) : (
    <>
      <Head title="Secrets" />
      <ProjectBackend view="Secrets" />
    </>
  );
}

function DemoSecrets() {
  const { p, projects, detail } = route(),
    s = p?.secrets.find((x) => x.name === detail);
  if (p && s) return <SecretDetails p={p} s={s} />;
  return (
    <>
      <Head title="Secrets">
        <Button
          icon={Plus}
          primary
          onClick={() => chooseProject((x) => secret(x))}
        >
          New secret
        </Button>
      </Head>
      <Panel>
        <List
          rows={projects.flatMap((p) => p.secrets.map((s) => ({ p, s })))}
          search={({ p, s }) => p.name + s.name}
          placeholder="Search secrets"
          empty="No secrets"
        >
          {({ p, s }) => (
            <Line
              key={p.id + s.name}
              title={s.name}
              icon={<KeyRound />}
              sub={p.name + " · v" + s.version + " · " + ago(s.at)}
              onClick={() => go("secrets", p, s.name)}
            >
              {s.targets.length} runtimes
            </Line>
          )}
        </List>
      </Panel>
    </>
  );
}
