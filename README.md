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

`src/main.tsx` starts the console. `src/app` owns routing and the shell, `src/pages` composes route views, and `src/features` holds feature workflows and detail views. Shared React components live in `src/components` and shared hooks in `src/hooks`. `src/animations/globe` owns flight timing, orbit input, and WebGL rendering. `src/styles/index.css` defines stylesheet order.

`src/domain` defines the shared data model. `src/state` owns navigation, persistence coordination, and operation commands. `src/simulation` owns local snapshot storage, sample data, and simulated progression. Run `npm run check:boundaries` to check import direction, cycles, and reachability through both eager and lazy routes. The production build runs the same check.

The Studio-style interfaces are original React components. The live integration plan and acceptance gates are in `build.md`.
