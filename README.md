# Hanoryx Cloud

Hanoryx Cloud has a private Ubuntu control plane and a separate browser demo. The Ubuntu service runs a Rust API, CLI and dashboard for creating empty project workspaces. It stores project records and creation history in SQLite.

## Ubuntu dashboard

The installed service listens on `127.0.0.1:7480` on Hanoryx. To reach it from the Mac, open an SSH tunnel and visit [the dashboard](http://127.0.0.1:7480/).

```sh
ssh -C -o BatchMode=yes -o ConnectTimeout=10 -o ExitOnForwardFailure=yes \
  -N -L 127.0.0.1:7480:127.0.0.1:7480 hanorxy
```

The owner token is stored on Hanoryx in `/etc/hanoryx-cloud/owner-token`. In a separate terminal, copy it directly to the Mac clipboard when you need to sign in.

```sh
ssh -o BatchMode=yes -o ConnectTimeout=10 \
  hanorxy 'sudo -n cat /etc/hanoryx-cloud/owner-token' | pbcopy
```

If direct SSH times out while Tailscale is connected, add `-o 'ProxyCommand=/Applications/Tailscale.app/Contents/MacOS/Tailscale nc %h %p'` before `hanorxy`.

The CLI runs against the same API. On Hanoryx, use the installed binary and owner token file.

```sh
sudo /opt/hanoryx-cloud/current/bin/hanoryx-cloud \
  --token-file /etc/hanoryx-cloud/owner-token --json projects
sudo /opt/hanoryx-cloud/current/bin/hanoryx-cloud \
  --token-file /etc/hanoryx-cloud/owner-token create 'My project'
```

See [Ubuntu installation](deploy/ubuntu/README.md) and [milestone evidence](PROGRESS.md).

## Backend source

[Vendored upstream components](vendor/supabase/README.md) provide Auth, Storage, PostgREST, database metadata and selected Studio logic. The [two-project proof](proof/m1/README.md) can run with pinned release images or images built from those sources.

## Browser demo

Use Node 24. Run `npm ci` and `npm run dev`. The demo build is in `dist/` after `npm run build`.

- Open the dashboard with six sample projects. Use ⌘K or Ctrl+K to jump to a page or application.
- Choose **New project** to start empty. Enable capabilities from its overview. **Settings → Simulation** can inject a failure into the next operation, pause telemetry, expire a session or open owner setup.
- Sign out from the avatar. For the demo, use the prefilled owner email and any eight-character sample password. The recovery and invitation links open in the console. Application users and sign-up settings are separate per project.
- Try **Athenaeum → Database** and switch to Musebase. The SQL simulator supports simple column selections, COUNT(*), LIMIT, SELECT 1 and confirmed DROP TABLE. Use the grid for row edits.
- **Repositories → Simulate push** starts a GitHub-triggered release. **Codex sessions** simulates an approval and writes a sample review to Files. Disconnect and reconnect to see replay.

## Verification

Install Chromium once with `npx playwright install chromium`. Run `npm test` for the demo and `npm run test:server` for the real dashboard, API and CLI. Run `npm run a11y` for automated demo accessibility checks. With the dev server running, `npm run screens` captures desktop and mobile views in `.impeccable/review/`.

## Boundaries

Demo records and events are synthetic. Browser storage holds the local demo, including uploaded files (256 KiB each) and query history. Use sample data only. Passwords and secret values are discarded. Clear site data to reset. Demo links are scoped to the current browser session.

`src/main.tsx` starts the console. `src/app` owns routing and the shell, `src/pages` composes route views, and `src/features` holds feature workflows and detail views. Shared React components live in `src/components` and shared hooks in `src/hooks`. `src/animations/globe` owns flight timing, orbit input, and WebGL rendering. `src/styles/index.css` defines stylesheet order.

`src/domain` defines the shared data model. `src/state` owns navigation, persistence coordination, and operation commands. `src/simulation` owns local snapshot storage, sample data, and simulated progression. Run `npm run check:boundaries` to check import direction, cycles, and reachability through both eager and lazy routes. The production build runs the same check.

The Ubuntu dashboard starts in `src/live/main.tsx` and uses the API in `server/src`. See [build.md](build.md) for the live integration plan and acceptance gates.
