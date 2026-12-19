# Build progress

## 2026-12-19 · Private deployment on Hanoryx

| Scope | Live evidence | Remaining |
| --- | --- | --- |
| M2 shared dashboard | `tests/backend-browser.mjs` passed two tabs, delayed SQL switching, insert/edit via Studio query helpers, mobile width and logout on the deployed service. `npm run test:server` and Rust Clippy passed locally. | Advanced schema editing is SQL-based. The table browser reads the first 100 rows. |
| M3 local sites | `tests/private-site.mjs` passed Basic access, credential rotation, invalid release retention and rollback. The deployed `apps/workspace` used real Supabase JS over the private gateway. `tests/workspace.mjs` verified a saved note and byte-identical file download after reload. | Only prebuilt text assets, up to 100 files and 2 MB serialized. Cloudflare, Git triggers and public routing deferred by owner choice. |
| M4 backends | CLI enabled PostgreSQL, Auth, REST and Storage for Hanoryx and Sandbox. `tests/backend.mjs` passed SDK 2.120.1 login/refresh, registration denial, concurrent DB identity, auth and role isolation, CRUD/RLS, RPC, private file operations and foreign signed URL rejection. | Email, self-registration, token rotation, general secret delivery and provider revocation remain open. Website password rotation uses systemd-creds. |
| M5 operations | Controlled Storage restart and REST stop/start returned to ready. Activity and Usage returned actual jobs and cgroup samples. Sample memory was about 101 MB for PostgreSQL, 127 MB for metadata and 10–94 MB per application service. | No arbitrary host imports, native/Docker workload manager or general log/file browser. Podman manages only the dedicated services. |
| M6 remote development | Existing SSH forwarding used throughout. | Codex session broker, interactive development previews and CodeMachi integration remain open. No CodeMachi checkout was found in the inspected project folders. |
| M7 recovery | `deploy/ubuntu/verify-backup.sh` and `verify-workspace.py` restored both project databases, roles, SQLite and runtime state. Isolated Auth and Storage read the restored login and object. The test note and object were removed from the live app afterward. A daily encrypted backup completed successfully. | Same-host only. No concurrent-write consistency guarantee, off-host target or full host reboot test. Incomplete operations are marked unknown after control restart. Verify state before retry. |

The dashboard is a system unit and the gateway runs under the dedicated hx-runtime user. The user unit allows 512 tasks because Podman's rootless port helpers exhausted 128 tasks on the second backend. Management and runtime restarts preserved all eight containers. Control traffic and private sites remain on separate origins. The [connection guide](README.md) and [recovery procedure](deploy/ubuntu/README.md) describe their boundaries.

## 2026-12-18 on Hanoryx

| Milestone | Status | Evidence |
| --- | --- | --- |
| M0 host discovery | Host baseline recorded | Ubuntu 26.04.1 LTS, x86_64, i7-8086K with 12 logical CPUs, 15,779 MiB RAM with 10,872 MiB available. The root SSD filesystem had 21 GiB free. The mounted HDD at `/srv/storage` reported 3.6 TiB available. Both visible drives reported passing SMART self-assessment. Podman 5.7.0 was installed after discovery and runs the proof rootless. |
| M1 backend feasibility | Backend proof passed on Hanoryx | `python3 proof/m1/verify.py` exercised two databases, independent signup policy, separate user records, scoped SQL, REST/RLS/RPC, token rejection, dedicated Storage and a disposable PostgreSQL restore. One postgres-meta service handled concurrent requests across the two scoped project connections. |
| M1 Studio browser integration | Open | Inspected pinned Studio source and verified its PostgreSQL metadata transport with real table edits and SQL. The self-hosted query handler chooses its database from process-wide environment variables. The next step is to adapt the Studio table and SQL request handlers to resolve the authorized project on the server and test concurrent tabs and stale responses in the browser. |
| M2 workspace slice | Deployed | The Rust API, CLI and dashboard create metadata-only workspaces and record their completed operations in one transaction. `npm run test:server` passed browser/API/CLI parity, concurrent idempotency, conflict responses, restart persistence and sign-out. The Ubuntu installer dry-run, install, health check, authenticated CLI and idempotent reinstall passed. The installed service is enabled at boot and bound to `127.0.0.1:7480`. Chromium signed in, listed projects and signed out through the SSH tunnel with a 390 px viewport. |
| M3–M7 | Open | Managed capabilities, local and Cloudflare app deployments, GitHub triggers, host operations, secrets, remote Codex and CodeMachi remain to be implemented. Codex CLI 0.167.2 is installed on Hanoryx. |

The first Ubuntu binary was built as a bounded job on Hanoryx using Rust 1.93.1. The installer takes prebuilt files and performs no compilation. The installed Linux binary also passed workspace creation, idempotent retry and restart with a separate disposable SQLite database. Rootless proof containers used synthetic data and were removed after verification. The live workspace store began empty.

### Upstream components

| Component | Tested version | Cgroup memory sampled after the synthetic requests | Readiness |
| --- | --- | --- | --- |
| PostgreSQL | 17.10 on Debian Bookworm | 74 MB shared | 1.74 s |
| Supabase Auth | 2.199.0 | 10–11 MB per project | 0.89–0.99 s |
| PostgREST | 14.18 | 12.2–12.4 MB per project | 0.74–1.01 s |
| Supabase Storage | 1.98.7 | 95 MB per project | 2.78–3.30 s |
| postgres-meta | 0.100.1 | 117 MB shared | 2.78 s |

Digests and limits are in [stack.py](proof/m1/stack.py). Readiness timings use already-pulled images. The connection snapshot showed one Auth connection and two PostgREST connections per project. The sample does not establish sustained app capacity. The control plane measured about 2.3 MB cgroup memory immediately after installation.

Studio source was inspected at [d65dacdb](https://github.com/supabase/supabase/tree/d65dacdb74d173f73839c98c09d74ddcc88a6502/apps/studio) from self-hosted/v0.8.6. Table and SQL data hooks depend on Studio's project-aware query cache, shared UI and pg-meta packages. The self-hosted server route sends the encrypted connection header to [postgres-meta](https://github.com/supabase/postgres-meta/tree/c9dcaa87909c6d56ff72ed041f224383da281ee3), but its environment-based connection resolver requires adaptation for dynamic project context. Upstream images supply the backend code and retain their own licenses. This repository contains the test configuration and fixture SQL.

### Source reuse

[The vendored sources](vendor/supabase/README.md) contain Auth, Storage, PostgREST and postgres-meta at the release revisions above, plus selected Studio logic from Supabase Master. The backend files were checked against their GitHub archives and the Studio selection against pinned GitHub blob hashes.

On Hanoryx, `proof/m1/verify.py` passed with the release images and again with source-built Auth, Storage and postgres-meta. The Auth test image used the compiled Linux binary and vendored migrations in the pinned release image. PostgreSQL and PostgREST ran from their release images. The source run passed independent sign-up, scoped SQL and REST, isolated Storage and signed URLs, Storage restart, table edits, concurrent project-bound SQL and a disposable PostgreSQL restore in 8.89 seconds. Both Hanoryx browser test suites passed. The shared dashboard still needs the project-aware adapter described in §22.4 of [build.md](build.md).

### Recovery and remaining verification

The proof exported roles without passwords and restored both project databases to a fresh PostgreSQL cluster in 8.32 seconds. It verified the restored application rows, Auth records and cross-project database grants. Storage file persistence was verified through service restart. A coordinated object-file, metadata and key restore and an off-host backup destination still need verification.

Project-specific signing keys rejected foreign Auth and Storage tokens. REST also enforced issuer, audience and expiry. The Auth and Storage public ingress still needs explicit claim policy, email flows, rate limiting and signing-key rotation evidence before enabling public signup or accepting application data.
