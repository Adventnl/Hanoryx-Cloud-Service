# Native hosting implementation and verification

The current increment targets one trusted Ubuntu runtime and the existing installation owner. A live Ubuntu check deployed Musebase staging using an image built and loaded on the host. The CLI observed the running container, its loopback listener, and its volume. The [coverage matrix](hosting-coverage.csv) indexes the 240 requested surfaces. `local` means a local test exercised a flow, `existing` identifies an earlier route, `partial` includes shared panels and provider simulations, and `gap` means no verified operator surface. Several entries point at the same panel. Treat none of these labels as production certification.

## Where requests go

| Caller | Boundary and behavior |
| --- | --- |
| Live project wizard | `Onboarding.tsx` and `workload.ts` send reviewed OCI plans through `plan_app` and `apply_app`. Git inspection reads manifests at one commit without running them. Repository metadata does not establish image provenance. |
| Named resources | `Workloads.tsx` uses `#/PROJECT/applications/workloads/WORKLOAD/SECTION`. The resource catalog lives at `resources/PROJECT.json` under the runtime state directory. Production uses the project UUID as its environment key. Other environments and every named workload receive generated UUIDs. |
| Owner API and CLI | POST JSON to `/api/v1/projects/PROJECT/backend` or pipe it to `hanoryx-cloud backend PROJECT`. The Rust control service validates project existence, owner authorization and mutation keys, journals the request digest, then uses its own credential on loopback port 7482. The runtime checks resource ownership and action type before dispatch. Environment membership currently groups resources. Every owner can manage every environment. |
| Host | Server uses an existing project's authenticated channel. The first project in the current selection receives host operation records. Install the runtime using the [Ubuntu instructions](../deploy/ubuntu/README.md). Enrollment binds the installed host's machine ID fingerprint with a five-minute challenge. It cannot provision another server. The control server, runtime and dashboard must be updated together. |
| Original container | Project UUID still selects `hx-app-UUID`. `scripts/hx deploy` uses the compatibility action `install_app`, which resolves a plan and requires an empty target unless an expected container ID was supplied. The old project controls and deep links continue to work. The primary container's releases are under Workloads → Project container. |
| Original site and backend | `Website.tsx`, `Backend.tsx`, `apps/workspace/deploy.mjs`, and `tests/private-site.mjs` retain the small text deployment API. The gateway reads both its JSON releases and new binary releases. Existing databases, credentials, service containers and private routes keep their project IDs. |
| Legacy mail | `hosting.py` translates old labels during observation. The data and configuration volume names, ownership mode, setup check and HTTP probe are preserved. Existing Bridge is still controlled through the project binding and fixed sudoers verbs in `bridge.py`. The helper, SSH recovery commands and existing setup guidance remain necessary. A general host service importer is outstanding. |
| Continuous deployment | `scripts/hx onboard` installs a timer. `continuous/profile.py` accepts privileged relay settings only from the bundled catalog. `sync.py` checks the push SHA and artifact digest. `deploy.py` calls the shared Podman installer with fixed ports and a probe. The separate wiki deployment tools, hard-wired relay, SSH installation and repository subscriptions remain outside the browser. Their migration and live cutover are outstanding. |

## Native fields and actions

All container edits replace the container and retain named volumes. Keep credentials in the secret store. Plans, manifests and log events exclude bound values. A workload can access every secret supplied to that workload.

| Field or action | Type, default and limits | Effect and verification |
| --- | --- | --- |
| `create_environment.name`, `create_workload.name` | Trimmed string, 1–64 bytes, no control characters. Up to 32 environments and 128 named workloads per project. | Names are unique within their parent. Read back with `resources`. |
| `create_workload.environment`, `kind` | Owned environment UUID and either `site` or `container` | Creates empty metadata. Use `workload` with the returned ID and a typed nested `request`. Sending a project operation inside this envelope fails. |
| Manifest v1 | JSON with version, image, port and config. The browser accepts only declared fields, injects the observed container ID and submits a typed plan. | Copy the JSON to reuse it. Tags resolve during review. Promotion reuses a recorded artifact. |
| `image`, `config.repository` | Required tagged or digest-pinned public Docker Hub or GHCR image. Optional GitHub owner/repository string. The owner CLI also accepts an existing host image tagged as described below. | Pull or inspect locally during review, persist the local Podman image ID and run with pull disabled. The ID is local to the host. |
| `config.kind`, `port`, `config.ports`, `config.udp` | web, service or worker. First TCP port or zero plus TCP and UDP arrays. Ports 1–65535, unique per transport, 10 total. Web requires a first TCP port. Workers accept none. | IPv4 loopback only. Reuse existing mappings when reported. Check TCP connections and display UDP mappings without claiming packet delivery. |
| `config.mount`, `config.configMount`, `config.chown` | Data path defaults to /data. Optional second distinct path. Up to six safe segments and 160 characters. Ownership adjustment defaults off. | Named suffixes -data and -config. Enabling ownership adjustment can modify volume ownership. Review before applying. Inspect retained paths and byte counts. |
| `config.memory`, `cpu`, `grace`, `restart`, `probePath` | See the [versioned field registry](../src/live/container-fields.json) or call `container_fields`. | Shared form and API choices. Podman checks process state, image health and optional HTTP 200 on the first listener. Failed readiness restores the previous container where possible. |
| `set_secret`, `config.secrets` | Names up to 48 uppercase letters, digits or underscores. Values up to 4096 bytes. Bind up to 24 single-line values by name. SITE_PASSWORD is reserved for site access. | systemd user credentials, versioned by target. Redeploy containers after rotation. Preview passwords rotate immediately. |
| `plan_app`, `apply_app` | Expected container ID or empty string, resolved image, configuration and binding versions. Plan validity 900 seconds. | Recheck identity and bindings. A per-container lock and cutover journal serialize swaps. A service interruption can close connections. |
| `promote_app`, `revert_app` | Deployed release UUID, target expected ID and source workload UUID for promotion. | Create another reviewable plan. Promotion between named containers rebinds destination secret versions. Rollback rejects rotated references. Neither restores data. |
| Site transfer | `upload` takes expected active UUID or null, and files with path, size and SHA-256. Up to 256 files, 32 MiB each, 128 MiB total, 4 open sessions and 64 total artifacts per site. | The manifest fixes the target, purpose and ordering. Paths use ASCII letters, digits, dot, underscore and hyphen. Hidden segments, traversal, duplicate paths, unsupported formats and missing index.html fail. See `runtime/web.rs` for MIME types. |
| Chunk transfer | PUT `/api/v1/projects/PROJECT/uploads/TARGET/SESSION/FILE_INDEX/OFFSET` with 1 byte to 1 MiB of binary data. CLI `upload-chunk PROJECT TARGET SESSION FILE_INDEX OFFSET` reads stdin. | Resume from the returned byte count. Replaying matching bytes is safe. Conflicting bytes fail. Reselecting the same folder resumes a pending session. Incomplete sessions expire after 24 hours and are removed on the next inventory or transfer management request. |
| `publish`, `rollback`, `unpublish` | Publish by session UUID after setting SITE_PASSWORD. | Check every length and checksum, then fetch the staged index through the password-protected gateway before switching the active release. Rollback swaps active and previous. Cancel incomplete uploads or delete inactive verified artifacts outside both protected slots. |
| `runtime_logs`, `usage`, `activity` | Latest 100 parseable log events at most, current Podman stats, last 50 project operations. | Only timestamps and allowlisted levels leave the log adapter. No raw body, live tail, historical series or notification service. |

Example configuration for an unrelated stateful service, to paste into the Manifest tab of an empty named container. This example requires a compatible public image on the target. It has not been run on Ubuntu.

```json
{
  "version": 1,
  "image": "docker.io/library/redis:7-alpine",
  "port": 6379,
  "config": {
    "kind": "service", "repository": "", "mount": "/data",
    "memory": 512, "cpu": 1, "restart": "unless-stopped", "grace": 10,
    "ports": [], "udp": [], "secrets": []
  }
}
```

## Deploy an image already on the host

Build or load a reviewed Linux OCI image into the rootless `hx-runtime` Podman store using existing host administration. Tag it as `localhost/hx-import-TARGET:COMMIT`, where TARGET is the project UUID for its primary workload or the named workload UUID. COMMIT is the full lowercase 40-character Git commit. Pass the tag to the CLI's `plan_app` action and compare the returned image ID with the one built on the host before submitting `apply_app`. The runtime checks that the tag belongs to the target, and the apply uses the recorded ID even if the tag later moves. Deploy the same image under a new target-specific tag when moving it between workloads. The owner console keeps its existing account requirement. Image loading stays with the host administrator.

## Failure handling and release gates

The control API stores idempotency digests in SQLite. After a control restart, fetching an unknown operation or replaying its key checks the authenticated runtime's outcome record. If no outcome exists, the status stays unknown. Inspect observed state before retrying. The runtime looks for interrupted Podman swaps at startup and before subsequent actions. It verifies candidate and prior identities before removing or restarting containers. This is a bounded recovery path. A general persistent job scheduler, cancellation and queued retry are outstanding.

Before a production migration, preserve the SQLite and runtime state, original binaries and helpers, deployment sources, credentials and independent volume backups. Inventory existing listeners, data, routes and service identities. Upgrade a disposable copy first. Compare observed identities before and after loading each project. Do not redeploy for adoption. Restore matching service binaries and state from the checkpoint if identity or route checks fail. Existing backup scripts do not capture Podman application volumes. The live Musebase staging deployment started with an empty application database. Migration and restoration of production data remain outstanding.

Run `npm run build`, `npm run test:server`, `npm run test:resources`, `python3 tests/hosting.py`, `python3 tests/continuous.py` and `node tests/wiki-relay.mjs`. The resource suite reserves loopback 7481–7483 and uses a disposable directory. It substitutes Podman and systemd-creds. It uses the real Rust services, SQLite, browser, authenticated static HTTP gateway and Python adapter. It interrupts a binary upload and restarts the runtime, then kills the control server during a simulated replacement and checks idempotent recovery. The [provider notes](provider-coverage.md) list unimplemented connections.
