# Hanoryx Cloud

A browser-only interactive console. Install dependencies with `npm ci`, then run `npm run dev`. Use Node 24. The static build is in `dist/` after `npm run build`.

## Explore

- Open the dashboard with six sample projects. Use ⌘K or Ctrl+K to jump to a page or application.
- Choose **New project** to start empty. Enable capabilities from its overview. **Settings → Simulation** can inject a failure into the next operation, pause telemetry, expire a session or open owner setup.
- Sign out from the avatar. For the demo, use the prefilled owner email and any eight-character sample password. The recovery and invitation links open in the console. Application users and sign-up settings are separate per project.
- Try **Athenaeum → Database** and switch to Musebase. The SQL simulator supports simple column selections, COUNT(*), LIMIT, SELECT 1 and confirmed DROP TABLE. Use the grid for row edits.
- **Repositories → Simulate push** starts a GitHub-triggered release. **Codex sessions** simulates an approval and writes a sample review to Files. Disconnect and reconnect to see replay.

## Verification

Install Chromium once with `npx playwright install chromium`. Run `npm test` to type-check, build and exercise the production bundle. Run `npm run a11y` for automated accessibility checks. With the dev server running, `npm run screens` captures desktop and mobile views in `.impeccable/review/`.

## Boundaries

All records and events are synthetic. Browser storage holds the local demo, including uploaded files (256 KiB each) and query history. Use sample data only. Passwords and secret values are discarded. Clear site data to reset. Private links are scoped to this browser session.

`src/model.ts` defines fixtures and types. `src/client.ts` handles snapshot storage. `src/store.ts` handles navigation, operation state and event simulation. Feature views live alongside shared UI primitives. A Rust integration will need authorized command and query endpoints, server-side state and event delivery in place of client mutations. The Studio-style interfaces are original React components. No upstream Studio source, real SQL execution, authentication, agent, backup, deployment or provider integration is included. No live gates in `build.md` have been tested.
