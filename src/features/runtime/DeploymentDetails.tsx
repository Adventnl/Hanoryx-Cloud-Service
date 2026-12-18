import { History } from "lucide-react";
import { Button } from "../../components/Button";
import { confirmAction } from "../../components/dialogs/dialogState";
import { Head } from "../../components/Head";
import { Info, Line, Panel } from "../../components/Panel";
import { Status } from "../../components/Status";
import { deploySteps } from "../../domain/constants";
import type { Project, Release } from "../../domain/types";
import { id } from "../../domain/values";
import { go } from "../../state/navigation";
import { busy, deploy } from "../../state/operations";
import { db, notify } from "../../state/workspace";

export function DeploymentDetails({ p, r }: { p: Project; r: Release }) {
  const a = p.apps.find((x) => x.id === r.app),
    job = db.jobs.find((j) => j.release === r.id),
    live = p.releases.find((x) => x.app === r.app && x.status === "Ready"),
    host = p.routes.find((x) => x.app === r.app)?.host;
  return (
    <>
      <Head title={r.title} back={() => go("deployments", p)}>
        {a?.rights.includes("Deploy") && (
          <>
            <Button
              icon={History}
              disabled={!live || live === r || r.status !== "Ready" || busy(p)}
              onClick={() =>
                confirmAction(
                  "Roll back to " + r.commit + "?",
                  "Reactivate this artifact. Database changes remain in place.",
                  () =>
                    deploy(p, {
                      ...r,
                      trigger: "Rollback",
                      id: id(),
                      title: "Rollback to " + r.commit,
                      status: "Building",
                      at: Date.now(),
                    }),
                  "Roll back",
                )
              }
            >
              Roll back
            </Button>
            <Button
              primary
              disabled={busy(p)}
              onClick={() => {
                const err = deploy(p, {
                  ...r,
                  trigger: "Manual",
                  at: Date.now(),
                  status: "Building",
                  id: id(),
                });
                if (err) notify(err);
              }}
            >
              Redeploy
            </Button>
          </>
        )}
      </Head>
      <div className="split">
        <Panel title="Deployment" action={<Status value={r.status} />}>
          <Info
            rows={{
              Application: a?.name || "Removed",
              Repository: r.repo,
              Commit: r.branch + " / " + r.commit,
              Trigger: r.trigger + (r.delivery ? " · " + r.delivery : ""),
              Build: r.build + " · " + r.recipe,
              Artifact:
                r.status === "Ready"
                  ? r.path + "@" + r.commit + " · " + r.build
                  : "Unavailable",
              Runtime: r.target,
              Delivery:
                r.build === "Cloudflare"
                  ? "Provider build"
                  : "Hanoryx artifact",
              Data: p.caps.Database ? "Auckland, NZ" : "No database",
              URL: host ? "https://" + host : "Private",
              Revision: r.status === "Ready" ? "rev_" + r.id : "Unpublished",
              "Serving commit": live?.commit || "None",
              "Release health":
                r.status === "Ready"
                  ? "Passed"
                  : r.status === "Failed"
                    ? "Failed"
                    : "Unavailable",
            }}
          />
        </Panel>
        <div className="stack">
          <Panel title="Build log">
            {job && (
              <Line
                title={"op_" + job.id}
                sub={new Date(r.at).toLocaleString()}
                onClick={() => go("operations", p, job.id)}
              />
            )}
            <pre>
              {deploySteps
                .slice(0, job?.step ?? 5)
                .map((x, i) => "0" + (i + 1) + "  " + x + " · OK")
                .join("\n")}
              {job?.error && "\n" + job.error}
            </pre>
          </Panel>
          {a && (
            <Panel>
              <Line
                title={a.name}
                sub={a.type}
                onClick={() => go("applications", p, a.id)}
              />
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
