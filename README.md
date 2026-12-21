# Hanoryx Cloud

The private Ubuntu service runs a Rust management API, CLI and shared dashboard. Empty projects store only workspace and operation metadata. Enable PostgreSQL, Auth, REST or Storage per project. Private sites can deploy independently of the database.

## Open the dashboard

Open [Hanoryx Cloud](https://console.hanoryx.com/) and sign in with the owner token. Select **Proton Mail → Overview** to monitor Bridge.

For private access on the Mac, join Tailscale and run `scripts/hx connect`. Open [the console](http://127.0.0.1:7480/) and sign in with the owner token. In another terminal, `scripts/hx connect --copy-token` copies it to the clipboard. The scripts require a known SSH host key, use Tailscale nc and default to the existing server and ~/.ssh/codex_server. Override HX_SERVER and HX_KEY for another installation.

## Hosting

Open a project's Overview. The hosting panel polls every 30 seconds while visible. Operations records management changes. One workload per project is supported alongside the existing database and site.

- **Proton Mail** controls the existing user service. Connect a mail client to 127.0.0.1 with IMAP 1143 and SMTP 1025, STARTTLS and the Bridge-generated password. Verify the Bridge certificate before trusting it. The probes read greetings only. Package checks compare the local apt index. The estimated deployment time comes from the creation time of the dpkg package file list. Directory usage includes the task-set-proton directory, not the remote mailbox. Stopping Bridge interrupts other clients.
- **Applications** accept public tagged images or pinned digests on ghcr.io and docker.io. For a GitHub project, publish a Linux amd64 container to GHCR first. Use only trusted workloads. A rootless container gets 512 MiB RAM, one CPU, a named volume at /data and optional loopback TCP forwarding. Leave the port empty for a worker. Replacing the container discards its writable layer. Back up /data separately before deploying. Checks pull the tag into the image cache without replacing the running container. Pinned digests never track new tags. The host does not prune images automatically.
- The assigned port may change after deployment. Add it to the tunnel with `scripts/hx connect PORT` at startup. If the dashboard tunnel is already open, use `scripts/hx forward PORT` separately. The container must listen on all interfaces inside its network namespace.

```sh
scripts/hx projects
scripts/hx mail status
scripts/hx mail check
scripts/hx create "Wiki"
scripts/hx deploy PROJECT_UUID ghcr.io/owner/wiki:v1 8080
scripts/hx status PROJECT_UUID
scripts/hx check PROJECT_UUID
scripts/hx restart PROJECT_UUID
scripts/hx stop PROJECT_UUID
scripts/hx start PROJECT_UUID
echo '{"action":"activity"}' | scripts/hx backend PROJECT_UUID
```

## Project tools

- Select a project. **Overview** shows observed service health. Enable Database before Auth or REST, then Auth before Storage. Start, stop and restart apply to project services only.
- **Tables**, **SQL** and **Policies** use the selected database's restricted SQL identity and the `app` schema. **Users** creates confirmed application accounts. Registration and email recovery are disabled. **Buckets** creates private buckets.
- **Database → REST API** gives the Supabase JS initialization code. Use the supplied project-specific storage key to avoid session collisions between apps on the same host. The client uses port 7481 through the SSH tunnel. Server-side applications on Hanoryx can use the same URL directly.
- **Deployments** deploys HTML and text assets. Set `SITE_PASSWORD` first. Open the resulting private URL with HTTP Basic username `preview`. Replace the password to rotate it. The site runs on port 7483 and has an independent browser origin. Use a recent Chromium browser for project subdomains of localhost. Only deploy trusted client code.
- **Operations** shows the latest 50 backend jobs. **Metrics** samples the project's running containers and shared infrastructure.

The real [Workspace app](apps/workspace) uses Supabase JS for password login, private notes and file transfers. To install on a fresh project with all four services enabled and a site password set, run the following from the Mac with the tunnel open. Omit `--init` on redeploy. It creates a notes table and files bucket on initial setup. Add an account under Users.

```sh
source scripts/transport.sh
ssh "${ssh_args[@]}" "$target" 'sudo -n cat /etc/hanoryx-cloud/owner-token' |
  node apps/workspace/deploy.mjs PROJECT_UUID --init
```

## API and CLI

Use the installed CLI on Hanoryx. The backend command reads a single JSON action from stdin. Use `--idempotency-key UUID` on retries. A repeated mutation returns the original operation without replaying result data.

```sh
hx() { sudo /opt/hanoryx-cloud/current/bin/hanoryx-cloud --token-file /etc/hanoryx-cloud/owner-token --json "$@"; }
hx projects
hx create 'My project'
echo '{"action":"enable","service":"database"}' | hx backend PROJECT_UUID
echo '{"action":"query","sql":"select current_database(), current_user"}' | hx backend PROJECT_UUID
echo '{"action":"status"}' | hx backend PROJECT_UUID
hx operation OPERATION_UUID
```

The browser and CLI both POST to `/api/v1/projects/{uuid}/backend`. See [supported action types](server/src/runtime/mod.rs). The control service authenticates to the runtime with a separate private credential. The runtime resolves the binding and talks to postgres-meta, Auth or Storage. Project SQL credentials, JWT signing secrets and administrative tokens stay on the host.

## Client contract

Verified with `@supabase/supabase-js` 2.120.1. The path prefix is the project UUID. Auth supports password sessions, refresh, get user and logout under `/auth/v1`. REST and RPC use `/rest/v1`. Use schema `app`, grant explicitly to `<database>_user` or `<database>_anonymous`, enable RLS, and reference `app.uid()` in policies. The [Workspace migration](apps/workspace/deploy.mjs) shows an example. Storage uses `/storage/v1` and an 8 MiB file limit. Paths start with the authenticated user's UUID and a slash. Only signed reads work without the project API key. The gateway buffers responses up to 10 MiB. Access tokens last 15 minutes and may outlive logout until expiry.

No external PostgreSQL port, Realtime, Edge Functions, social login, mail delivery or full SDK compatibility is provided. Public publishing and repository triggers are disabled. See [installation and recovery](deploy/ubuntu/README.md) and [milestones](PROGRESS.md).

## Backend source

[Vendored upstream components](vendor/supabase/README.md) provide Auth, Storage, PostgREST, database metadata and selected Studio logic. The [two-project proof](proof/m1/README.md) can run with pinned release images or images built from those sources.

## Develop the console

Use Node 24. Run `npm ci` and `npm run dev`, then open [localhost:5173](http://localhost:5173/). The dev server and the Ubuntu release use the same console and owner sign-in. Vite proxies `/api/v1` to the configured Hanoryx API, which defaults to `http://127.0.0.1:7480`. For a local Rust service or SSH tunnel, run `HANORYX_API_ORIGIN=http://127.0.0.1:7480 npm run dev`.

Build with `npm run build` or `npm run build:server`. The latter writes the same console to `server-dist/` for the Ubuntu release.

## Simulation and tests

Run `npm run dev -- --mode demo` to exercise the simulation locally. `npm run build:demo` writes its fixture build to `demo-dist/`.

- Open the dashboard with six sample projects. Use ⌘K or Ctrl+K to jump to a page or application.
- Choose **New project** to start empty. Enable capabilities from its overview. **Settings → Simulation** can inject a failure into the next operation, pause telemetry, expire a session or open owner setup.
- Sign out from the avatar. For the demo, use the prefilled owner email and any eight-character sample password. The recovery and invitation links open in the console. Application users and sign-up settings are separate per project.
- Try **Athenaeum → Database** and switch to Musebase. The SQL simulator supports simple column selections, COUNT(*), LIMIT, SELECT 1 and confirmed DROP TABLE. Use the grid for row edits.
- **Repositories → Simulate push** starts a GitHub-triggered release. **Codex sessions** simulates an approval and writes a sample review to Files. Disconnect and reconnect to see replay.

## Verification

Install Chromium once with `npx playwright install chromium`. Run `npm test` for the demo and `npm run test:server` for the real dashboard, API and CLI. Run `npm run a11y` for automated demo accessibility checks. With the dev server running in demo mode, `npm run screens` captures desktop and mobile views in `.impeccable/review/`.

## Boundaries

Demo records and events are synthetic. Browser storage holds the local demo, including uploaded files (256 KiB each) and query history. Use sample data only. Passwords and secret values are discarded. Clear site data to reset. Demo links are scoped to the current browser session.

`src/main.tsx` starts the console. `src/app` owns routing and the shell, `src/pages` composes route views, and `src/features` holds feature workflows and detail views. Shared React components live in `src/components` and shared hooks in `src/hooks`. `src/animations/globe` owns flight timing, orbit input, and WebGL rendering. `src/styles/index.css` defines stylesheet order.

`src/domain` defines the shared data model. `src/state` owns navigation, persistence coordination, and operation commands. `src/simulation` owns local snapshot storage, sample data, and simulated progression. Run `npm run check:boundaries` to check import direction, cycles, and reachability through both eager and lazy routes. The production build runs the same check.

The console uses the Rust API in `server/src`. The project pages in `src/pages` connect to it through `src/api` and the live feature controls. See [build.md](build.md) for the integration plan and acceptance gates.
