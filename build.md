# Hanoryx Cloud — Build Plan v3

**Status:** See [PROGRESS.md](PROGRESS.md) for verified implementation and open gates. Sections 22–30 provide mandatory detail and acceptance criteria, and take precedence over any less-specific wording above.

**Authority:** This plan supersedes the earlier Supabase-distribution-based plan. The six explicit owner decisions below are binding. Proposed implementation details remain subject to evidence. Do not claim existing repositories, credentials, integrations or hardware have been inspected.

## 1. Product and architectural decisions

Hanoryx Cloud is an independent, project-oriented cloud management and development platform for the owner's existing Ubuntu server. It selectively reuses mature open-source software, including Supabase components and Studio database interfaces, without inheriting the single-project self-hosted Supabase distribution. Hanoryx owns provisioning, lifecycle, routing, permissions, deployments, secrets and remote development. The MacBook and browser are responsive clients; persistent work runs on the server or selected external provider.

Binding decisions:

1. Each backend project receives a separate PostgreSQL database on a shared PostgreSQL installation by default.
2. Application identities and registration policies are independent; Hanoryx has a separate owner identity.
3. Adapt useful Supabase Studio database interfaces and build Hanoryx navigation around them.
4. Creating a project creates a lightweight workspace only. Database, Auth, Storage and other capabilities are opt-in.
5. Prove both a lightweight Ubuntu application and a Cloudflare static site early.
6. Require basic PostgreSQL backup and tested restore, without building a backup dashboard.

Retained requirements: Rust for new infrastructure backend and CLI; existing languages for reused components; dashboard/API/CLI parity for Hanoryx operations; manual and GitHub-triggered deployments; systemd and Docker; central secrets without compulsory New Zealand traffic detours; Tailscale, Cloudflare Tunnel, SSH/SFTP, private previews, persistent server-side Codex and verified CodeMachi integration; disk visibility and scoped files; fast Ubuntu initialization; basic metrics and logs. Remote desktop is desired but separately gated. Multi-node scheduling, RTX 3060 offloading, Kubernetes, VMs, game servers, distributed storage, plugin marketplace, other coding providers and a backup product are deferred.

## 2. Resolve contradictions explicitly

- Database separation is not host isolation. PostgreSQL superusers, shared CPU, disk and memory remain common failure domains. Enforce project credentials, connection budgets and workload limits; do not market hostile-tenant isolation.
- Owner administration is not application login. Provide administrative user management, not implicit impersonation or a universal application JWT. If the owner later wants one end-user identity across apps, design explicit federation separately.
- Studio is not a provisioning API. Reuse its interface and supported backend contracts only after tracing dependencies. Never switch project context through an untrusted client-supplied connection string.
- Empty projects must not launch services. Capability provisioning must be explicit and independently reversible where safe.
- Cloudflare hosting does not imply edge-hosted databases or Auth. Track build, runtime and data locations separately.
- Central secret management does not imply immediate revocation of distributed credentials. Document provider-side rotation and direct versus proxy paths.
- Rust does not make the entire stack lightweight. Measure actual resource usage and constrain build/agent concurrency.
- A disconnected client is not a crashed server. Distinguish durable session history, live execution and restart recovery.
- PostgreSQL backup is not complete application recovery. Include object data, required configuration and key recovery procedures before important data is accepted.
- Fast installation should use prebuilt versioned artifacts, not compile Studio on the production host by default.
- Proposed operational rule: application runtimes should survive control-plane downtime. Avoid making the management API an obligatory application data-plane proxy.

## 3. System topology

```mermaid
flowchart TD
  UI[Hanoryx UI with Studio-derived database views] --> API[Rust control plane]
  CLI[Rust CLI] --> API
  CM[CodeMachi or remote client] --> API
  API --> META[(Control database)]
  API --> JOB[Durable provisioning and deployment jobs]
  JOB --> HOST[Restricted host adapters]
  JOB --> CF[Cloudflare adapter]
  JOB --> PG[Shared PostgreSQL cluster]
  PG --> A[(Project A database)]
  PG --> B[(Project B database)]
  API --> DEV[Codex session broker]
  HOST --> RUN[systemd and Docker workloads]
  DEV --> WS[Scoped workspaces]
  CLIENT[Application clients] --> ROUTE[Application routing]
  ROUTE --> SERVICES[Project-specific Auth REST Storage or custom API]
  SERVICES --> A
  SERVICES --> B
```

The diagram is conceptual: each service is bound to exactly its authorized backend; arrows to A and B represent different service instances or verified tenant mappings, not unrestricted access. Control-plane APIs are private. Application routing, PostgreSQL, Auth and other runtime services continue independently where feasible. A provider failure must not be represented as success.

## 4. Component reuse and feasibility gates

Keep pinned upstream source for Supabase Auth, Storage, PostgREST and postgres-meta in [separate component directories](vendor/supabase/README.md). Reuse their service implementations and migrations. Build and run each as an independently versioned component. PostgreSQL remains the shared engine, with separate databases and credentials per enabled project. Each enabled project has its own Auth, REST and Storage service configuration. Keep Storage instances dedicated until any shared arrangement passes the isolation proof. Realtime, Edge Functions, analytics and pooling are optional. Choose a supported gateway after inventory. Use APIs available in the pinned self-hosted components.

Use the copied Studio logic for the separate Database, Auth and Storage sections of the shared Hanoryx dashboard. Reuse table, SQL, schema and policy operations through their existing postgres-meta contracts. Keep Hanoryx code focused on resolving the authorized project, provisioning its resources, and routing requests. Check each imported Studio path for hosted-only endpoints and singleton configuration before wiring it into the dashboard. If extraction requires a large fragile fork, present evidence and alternatives before replacing the agreed interface strategy. Retain upstream copyright, licenses and notices, and record revisions and local patches in the source manifest.

### Mandatory two-project proof before full implementation

- Start a disposable PostgreSQL cluster; create A and B databases, project-specific login roles and migration identities. Configure required extensions and upstream bootstrap SQL explicitly; verify their availability and version compatibility.
- Revoke unintended default CONNECT privileges, inspect PUBLIC privileges and search paths, restrict role membership, prevent app roles from creating roles/databases or accessing control metadata. PostgreSQL roles are cluster-wide; use unique role names and explicit grants. Never grant project users cluster superuser.
- Configure independent Auth processes with distinct database credentials, signing keys/issuers, external URLs, callback allowlists and registration settings. Do not use unsupported inherited Auth multitenancy. Validate token audience/issuer, cross-project token rejection, key rotation and session expiry. Use supported upstream role/schema expectations; if a component requires incompatible cluster-wide roles or privileges, stop and resolve rather than weakening isolation.
- Configure PostgREST with project-specific database connection and authorization roles. Test REST, RLS, RPC, direct SQL, connection pooling and token rejection. Do not expose arbitrary schema selection as tenancy.
- Test Storage with separate metadata and object namespaces, signed URLs, upload/download/delete and cross-project access. If shared multitenancy is not proven, use separate instances or defer Storage; never silently share unrestricted buckets.
- Prototype Studio switching A to B and back. Bind all privileged requests to server-authorized project context; isolate query caches, connection pools and asynchronous responses. Test concurrent tabs and stale requests. SQL editor uses scoped project administration credentials, not cluster superuser.
- Measure idle and loaded resource cost of each component, connection counts, startup and disk footprint. Document supported SDK/API compatibility and unsupported features. Do not claim complete Supabase compatibility.

Exit gate: two real isolated backends, independent sign-up policy, successful authorized operations and failed cross-project attempts; working Studio table/SQL operations for both; measured resource cost. If shared cluster constraints cannot be satisfied, present alternatives (dedicated cluster for exceptional projects or different component) and obtain approval before changing the default architecture.

## 5. Host discovery and installation

Read-only inventory first: inspect actual repositories, Ubuntu release, CPU, RAM, SSD/HDD mounts and health, available disk, ports, Docker, systemd, database, proxies, Tailscale and Cloudflare configuration. User confirmed additional 16 TB HDD storage; reported 16 GB RAM and earlier i7-8086K/128 GB SSD details must be verified. Do not expose credentials. Identify existing production services and measure baseline usage. Inspect CodeMachi source and Codex version/interfaces if available.

Installer: preflight architecture/version, dependencies, ports, storage and permissions; dry-run and explain planned changes; use pinned prebuilt binaries/images, checksums, unique generated secrets, persistent configuration and restrictive permissions. Support interrupted/repeated initialization, explicit upgrade/uninstall, retained data and recovery instructions. Do not format disks, reinstall Ubuntu, overwrite existing proxies or adopt unknown services. Build artifacts in development/CI, not production by default. Test fresh installation, re-run and restart; measure installation time rather than promising it.

## 6. Rust control plane and CLI

Start as one modular deployable service, not a fleet of microservices. Axum, Tokio, SQLx, Serde, Clap, Reqwest and tracing are candidates. Follow existing repository conventions after inspection. Use versioned API contracts, typed validation, structured errors, request IDs, pagination, timeouts and authenticated operations. UI and CLI call the same API. CLI provides help, machine-readable JSON, meaningful exit codes, secure login/token storage and safe noninteractive execution. Upstream interactive database tools need not be duplicated as bespoke CLI commands.

Run the API unprivileged. A narrow trusted host helper may execute allowlisted operations with validated typed arguments; no arbitrary shell command endpoint. Docker socket authority is effectively host privilege. Keep it out of browsers, agents and the general API process where feasible. Use scoped systemd authorization. Separate platform owner, app users, build workers, agent accounts and deployment identities. Require explicit approval for destructive actions, public exposure and paid provisioning.

Durable jobs: persist operation ID, desired state, observed state, steps, attempt, timestamps, error and ownership. Use idempotency keys, per-resource locks, bounded retries, timeouts, cancellation and reconciliation after restart. External provider operations are not atomic with PostgreSQL transactions: record intent, discover results and compensate only resources demonstrably owned by the failed operation. Never delete imported/shared resources as automatic rollback. Prevent concurrent project deletion and provisioning. Record audit events without secrets or terminal contents by default.

## 7. Project model and capability lifecycle

Core entities: Project (stable ID, owner, name, lifecycle); Capability (type, desired/observed state, config version); ResourceBinding (provider, external ID, ownership/control level); Endpoint (hostname, protocol, audience, upstream, TLS/access policy); Deployment (commit, build executor, artifact, runtime target, provider revision, health); Operation (durable steps); Secret (scope, version, protected reference); Session (workspace, agent, execution state, event cursor); Preview (target, access, expiry); AuditEvent (actor/action/target/result/time/request ID).

Project creation writes metadata only. Add database, Auth, REST, Storage, runtime or external deployment explicitly. Define dependency graph and capability states absent/provisioning/ready/degraded/failed/deleting; do not equate desired state with reality. Auth and REST require compatible database capability; Storage dependencies depend on validated implementation. Support rename, archive and explicit deletion with dependency and data-loss preview. Use stable IDs independent of display names. Distinguish discovered, monitored, managed and Hanoryx-owned resources. Linking does not migrate or transfer ownership. Existing resources are read-only until authorized; migration/import requires separate tested procedures.

## 8. Dashboard

Build Hanoryx navigation and project context around Studio-derived database views. Global inventory and per-project pages for enabled capabilities, applications, deployments, networking, development, files, secrets and status. Show actual backend identity, target location, ownership, provider status, stale data, errors and operation progress. Hide or explicitly label unsupported features; no fake buttons. Preserve useful Studio table/SQL/schema/policy functionality with scoped access. Compact developer-oriented visual design, not decorative dashboards. Test project switching, concurrent tabs, authorization and upstream regressions. Keep frontend assets versioned and prebuilt.

## 9. Identity and application backend

Use a separate management identity realm; choose supported mature authentication mechanism, potentially a dedicated Supabase Auth instance, after prototype. Bootstrap owner securely, disable public management registration, support session expiry and secure recovery. No hardcoded passwords. Application Auth is independently configured per project where enabled. Public registration defaults off; enabling it requires verified email delivery, callback URLs, rate limits, reset and confirmation flows. No social login required initially.

Admin may manage application users through authorized management operations; do not automatically issue app-user tokens or share password databases. The owner also wants convenient access across their applications: provide an explicit secure owner sign-in or per-app membership workflow and test it. Management identity alone does not establish an app session. If supported federation is unavailable, use individually provisioned owner app accounts and surface the limitation; do not claim single sign-on. Validate issuer, audience, expiry and signing key; locally validate JWTs with cached public keys where supported, document revocation delay and rotation. Keep service-role and database admin credentials out of browser bundles. Enforce RLS, grants and backend authorization. Public clients receive only intended public credentials. Application data requests go directly to the appropriate runtime/API, not through management service.

## 10. Secrets and request routing

Store project-scoped secrets using a reviewed encryption/key-management scheme or established secrets service. Separate key material from encrypted records where practical; restrict access, redact logs, record version/distribution and rotation. No claim of protection against full host compromise. Secure bootstrap and recovery of encryption keys; do not back up encrypted data without a recoverable key procedure.

Trusted backend direct access is preferred when latency matters: provision credentials to authorized runtime, call provider directly. A public frontend cannot hold a private provider key. Optional regional/Cloudflare Worker proxy or server gateway only when justified; evaluate provider support, streaming, quotas and cost. LiteLLM is a candidate, not selected. Central revocation cannot erase distributed copies; rotate/revoke with provider. Do not promise universal usage metering or zero latency. Test unauthorized reads, rotation, deletion, log redaction and direct/proxy latency including time to first token. Cloudflare secrets use supported provider secret mechanisms.

## 11. Storage, files and recovery

Use verified SSD capacity for active database/build data where appropriate; HDD for large objects/datasets where measured suitable. Never automatically format, partition, mount over or move data. Show filesystem/mount/capacity/free space and warnings. Set quotas or admission thresholds; monitor inode and disk exhaustion. Distinguish object storage from host filesystem. SFTP via OpenSSH; scoped dashboard file browser for authorized roots, safe uploads/downloads and optional edits. Prevent traversal, symlink escape, races and unauthorized overwrite; do not expose unrestricted host files.

Basic backup is required, not a product. Use supported PostgreSQL backup tools (e.g. per-database pg_dump and required cluster role/global configuration export), secure permissions, encrypted storage where appropriate, retention and documented restore. Test restore into a disposable database/cluster, including roles, extensions, Auth metadata and application queries. Define recovery point and recovery time goals after measuring. Coordinate database metadata with object data; document object copies, control-plane metadata, config, encryption/signing keys and recovery ordering. A backup on the same physical host does not protect against host loss; document off-host copy requirements for important data and obtain destination approval. No backup dashboard or elaborate DR orchestration. Never mark production-ready until recovery evidence exists.

## 12. Native and container applications

Discover permitted systemd units and Docker workloads. Read-only by default; explicit import and start/stop/restart rights. Show observed state, health, restart policy, ports, logs and resource metrics. Use journald bounded filters and container logs; handle missing permissions. Hanoryx-created systemd apps use dedicated accounts, restricted working directories, secret references and resource limits. Docker apps use approved images/Compose with explicit mounts, networks, limits and no implicit privileged mode or host socket. Separate platform containers, imported and owned workloads. Preserve runtime availability during dashboard restart. Test real disposable native service and container through UI/API/CLI.

## 13. Deployment and GitHub

Model source revision, build executor, artifact, runtime target, endpoint, provider revision and health independently. Manual dashboard/CLI and authorized GitHub triggers share durable operation records. Pin commits and immutable artifacts; sandbox builds with scoped credentials, CPU/RAM/disk/time/concurrency limits. Untrusted pull requests do not receive production secrets. Validate webhook signatures, deduplicate delivery IDs, authorize repository/branch and record exact commit. Handle out-of-order events and concurrent deployments; failed builds must not promote. Keep previous healthy revision where supported; rollback does not undo database migrations or external side effects.

Local target: deploy static or persistent app using existing systemd/Docker and compatible routing. Health check before promotion, restart policy, bounded logs, private by default. No silent DNS/proxy replacement.

Cloudflare target: evaluate current official Workers Static Assets/Workers APIs and Wrangler; prefer supported static asset deployment for new projects, retain Pages only when needed. Separate Cloudflare native Git builds from Hanoryx-controlled uploads. Avoid building every Cloudflare app on Ubuntu. Verify provider-specific deployment mode constraints, status, quotas, costs and rollback. Reconcile externally initiated changes. A Cloudflare-hosted frontend may still use NZ-hosted data services; show actual dependency locations. Do not claim all server runtimes work on Workers.

Gate: deploy real static Cloudflare site and persistent Ubuntu app through dashboard/CLI, trigger authorized GitHub change, verify failed build handling, observed status and runtime survival after management restart. Missing credentials block live verification, not implementation of safe local tests.

## 14. Network, SSH and previews

Inventory existing Tailscale, Cloudflare Tunnel, DNS, TLS and proxy configuration. Private management and development via configured tailnet; explicit public application publishing through compatible provider routes. Distinguish Tailscale Serve (private) and Funnel (public). Endpoint registry tracks audience, protocol, upstream, access policy and observed status. Never publicly expose database admin, Docker, Studio or agent broker by default. Validate CORS, callback URLs, WebSockets and certificate behavior. Prevent arbitrary internal proxy targets/SSRF and DNS rebinding where applicable.

Reuse OpenSSH and SFTP. Browser terminal if useful: maintained renderer, authenticated PTY broker, restricted account, resize, backpressure, disconnect handling and actual exit status. Use tmux where persistent shells are needed. Private previews register authorized workspace/port, support WebSockets, access policy, expiry and cleanup; no arbitrary host destinations. Local UI input stays responsive but remote results incur network latency.

Remote desktop/RDP is desired but gated: inspect existing desktop/session environment, choose maintained solution and test private access/resource overhead. Do not install a full desktop or expose RDP automatically. Not a prerequisite for core deployment or coding.

## 15. Remote development and CodeMachi

Inspect actual CodeMachi repository and supported extension points. Evaluate official Codex app-server protocol, authentication, remote transport, event schemas, approvals and resume behavior against pinned version. Prefer supported protocol over custom terminal scraping. Do not expose raw app-server publicly or assume it supplies multi-user authorization. Separate ChatGPT sign-in from API billing; use authorized owner account, do not assume subscription can serve unlimited users. Never copy credentials insecurely.

A prompt submitted from native client starts execution in an authorized server workspace. Keep input/rendering local; stream real structured events. Persist session ID, workspace, provider thread ID, execution state, event sequence/cursor and bounded redacted history before promising replay. Client disconnect does not terminate server execution; reconnect replays events. Distinguish server reboot recovery from thread resume; report interrupted/unknown honestly. Cancellation requires confirmed process state. Approval requests must be bound to correct session and actor, expire appropriately and survive reconnect where supported.

Coding/build agents execute arbitrary code: isolate workspaces and identities, restrict filesystem mounts, secrets, host sockets, network and resource consumption according to trust model. Do not treat ordinary containers as guaranteed hostile-tenant security. Avoid root and production credentials by default. Git worktrees may prevent concurrent edits; preserve dirty changes. Link changed files, logs and private preview to session. Test simple remote client before CodeMachi integration. Other providers and machine selection deferred.

Gate: real Codex task runs on Ubuntu, client disconnects, task continues, reconnect retrieves events, private preview works and unauthorized access fails. Report actual CodeMachi integration and any unavailable source/credentials.

## 16. Resource management and observability

Collect real host CPU, memory, disk, process/container and application health; distinguish unavailable metrics from zero. Bounded logs, filters and request/operation IDs; redact secrets. Measure baseline and incremental PostgreSQL, Auth, REST, Storage, Studio, Rust API, build and coding-session cost; measure peak memory, connection count, disk I/O and startup. Use connection budgets, resource limits, build/session concurrency and admission control; do not set unsupported fixed capacities. Shared cluster is a noisy-neighbor and failure domain. Measure direct and proxied latency from relevant locations. Prefer host metrics over installing a large observability stack. No guarantee of specific RAM use.

## 17. Security, upgrades and failure handling

Threat model: single trusted platform owner, independent app users, potentially untrusted repositories/agent output and public application traffic. Do not promise safe hostile multi-tenant hosting. Separate identities and privilege boundaries; validate inputs, paths, webhook events, SQL context and provider options. No shell interpolation of untrusted input. Protect secrets, TLS and sessions; audit privileged operations. Pin dependencies and upstream revisions, monitor advisories, test migrations and upgrades in disposable environments. Version provisioning templates and track per-project compatibility. No automatic major PostgreSQL upgrades. Reconcile jobs and provider state after crashes; handle full disk, missing credentials, outages and stale data. Avoid destructive changes without explicit approval and recovery evidence.

## 18. Milestones and acceptance evidence

| Phase | Deliverable | Required evidence |
|---|---|---|
| M0 | Read-only discovery | Redacted host/repo inventory, measured baseline, no modifications |
| M1 | Multi-project feasibility | Two databases, independent Auth/REST, Storage feasibility, negative isolation tests, resource measurements |
| M2 | Studio and control-plane vertical slice | Safe project switch, real table/SQL operation, lightweight project creation, durable job, UI/API/CLI parity |
| M3 | Early deployment | Real Ubuntu app and Cloudflare static site, Git trigger, failure handling, provider reconciliation |
| M4 | Backend capabilities and secrets | On-demand provisioning, independent identity, verified Storage, direct secret use, restore test |
| M5 | Host management | Real systemd/Docker operations, scoped files, disk/status/logs, private routes |
| M6 | Remote development | SSH, real Codex disconnect/reconnect, private preview, verified CodeMachi integration or explicit blocker |
| M7 | Hardening | Repeatable installer, recovery, upgrade tests, security and measured real-host acceptance |

M1 is a blocking feasibility gate, not a requirement to polish every UI before deployment. M3 deliberately proves both hosting destinations early. Do not accept important data before recovery prerequisites are tested. RDP separately evaluated after core workflows.

## 19. Testing and evidence

Unit/contract: validation, authorization, job transitions, idempotency, ownership, capability dependencies, token issuer/audience, secret masking, webhook deduplication, path safety, CLI JSON/exit codes, event cursors. Integration: disposable PostgreSQL/Auth/PostgREST/Storage, Studio context, Docker/systemd, routing and migrations. Negative tests: cross-project SQL/REST/Auth/Storage, wrong JWT, stale UI request, unauthorized agent/preview, symlink escape, invalid webhook, duplicate jobs, failed build, disk pressure, provider outage, interrupted provisioning, management restart and secret leakage. Never run destructive tests against real data.

End-to-end: initialize supported Ubuntu environment without harming sample existing services; owner login; create two empty projects; provision distinct backend capabilities; verify independent registration and denied cross-project access; deploy local and Cloudflare apps and Git change; manage native/container workloads; use authorized secret without browser exposure; run remote Codex and reconnect; restore database and required metadata/object data in disposable environment; restart management and confirm workloads survive; rerun installer safely.

Record exact versions, commands, environment and observed results. Mocks do not prove live integration. Missing server access, credentials or CodeMachi source are blockers; do not mark gates passed. Keep PROGRESS.md or existing equivalent with milestone, evidence, changed files, failures and next actions.

## 20. Coding-agent instructions and definition of done

Read entire plan and repository instructions. Inspect before modifying. Start M0/M1; implement a working vertical slice instead of empty scaffolding. Preserve existing data and services. Work independently on reversible development; ask only for consequential unresolved architecture changes, unavailable access or authorized destructive/external actions. Do not silently change the six decisions. Use upstream version-specific documentation and licenses. No unrequested server rebuild, public exposure, paid resources, destructive migration or data deletion. Test proportionately and provide reproducible run instructions and transparent limitations.

Initial release is complete when owner can securely use Hanoryx UI/CLI on existing Ubuntu; create lightweight projects and provision verified independent backends; manage real services; deploy local and Cloudflare applications manually and via GitHub; manage secrets without mandatory central traffic routing; run/reconnect to server-side Codex and private preview; use supported CodeMachi integration or explicitly obtain a scope decision if blocked; restore important data; and repeat installation with measured resource usage. No placeholder, mock or untested claim counts as done.

## 21. Upstream references to verify against pinned versions

- Supabase self-hosting: https://supabase.com/docs/guides/self-hosting
- Studio source and README: https://github.com/supabase/supabase/tree/master/apps/studio
- Supabase Auth (including unsupported inherited multitenancy): https://github.com/supabase/auth
- Supabase Storage: https://github.com/supabase/storage
- PostgreSQL documentation: https://www.postgresql.org/docs/current/
- PostgREST documentation: https://docs.postgrest.org/
- Cloudflare Workers static assets: https://developers.cloudflare.com/workers/static-assets/
- GitHub webhook validation: https://docs.github.com/en/webhooks/using-webhooks/validating-webhook-deliveries
- Tailscale Serve: https://tailscale.com/kb/1312/serve
- Codex source and app-server: https://github.com/openai/codex

These are implementation research starting points, not evidence that integrations have been executed. The shared-cluster role compatibility, Studio extraction, Storage tenancy, actual resource capacity and CodeMachi integration remain the principal unresolved engineering gates.

## 22. Detailed implementation contract: one interface, many projects

This section makes the intended product behavior concrete. A Hanoryx installation has **one shared management application** and one owner-facing project selector. It must not start a Studio frontend for each project. An app may need its own small Auth, PostgREST or other backend process if the supported upstream component cannot safely share one process across independently configured projects; these are application services, not extra Studio dashboards. Measure the cost and show it before enabling capabilities. A project that contains only a static Cloudflare website needs no local database, Auth server or Storage service.

### 22.1 Resource and trust boundaries

Separate four kinds of access:

1. **Platform control:** the owner's authenticated session can request allowed management operations. Its session must not double as an application user session or as a direct PostgreSQL superuser credential.
2. **Project database administration:** a narrowly privileged, server-side project-specific credential can operate on that project's database. Owner-initiated SQL is powerful within that database. The database interface must tell the owner which database is active and the authority of the current session.
3. **Application runtime:** the app and its supporting services have their own limited credentials. Public REST callers use roles and policies appropriate to their identity; service roles stay server-side.
4. **Host operation:** a restricted helper performs an enumerated set of host changes after authorizing the requested operation. A helper with Docker socket access still has significant host authority; do not describe it as harmless.

The first release is for one trusted platform owner and the owner's apps, not a public hosting service for mutually hostile customers. Independent app users must be unable to access another app's data. Ordinary process/container isolation does not make untrusted code completely safe. Treat filesystem contents, dependencies, Git hooks, build scripts, agents and third-party webhooks as untrusted input.

### 22.2 What Create Project does

- Validate name and owner; generate a stable, opaque project ID. Display names can change without renaming database identifiers or filesystem directories. Avoid placing raw project names into shell commands or SQL identifiers.
- Persist a project record with state, timestamps and requested settings; return its ID and a durable operation ID. Repeated requests with the same idempotency key produce the same logical result.
- Show a project overview with no enabled capabilities. It must not create a PostgreSQL database, an Auth process, a bucket, a Studio frontend or public route. A project is an organizational workspace until capabilities are explicitly enabled.
- Offer actions to add a database, backend authentication, REST API, object storage, app/service, repository, deployment or development workspace. Show prerequisites and resources that will be created. Enabling one capability may request its proven prerequisites only after showing them; never silently enable a full stack.
- Distinguish `absent`, `provisioning`, `ready`, `degraded`, `failed`, `deleting` and `unknown`, with the last observed time and actionable error. A process existing or a job being queued does not mean a capability is ready.
- Archiving should stop new management activity without silently stopping applications or deleting data. Deletion must list project-owned, imported and shared resources separately, show what will be removed and preserve shared/imported resources unless separately authorized. Require explicit confirmation before destructive action; keep a final audit record.

### 22.3 Database capability workflow

1. Check PostgreSQL version, capacity, extensions, role naming compatibility, connections and available disk. Identify the owned cluster. Do not automatically take over an existing production PostgreSQL installation without approval and compatibility evidence.
2. Persist an operation with a stable database identifier, a unique credential reference and an ownership marker. Generate project-specific roles using server-controlled identifier quoting. Keep administrative and runtime credentials separate. Provision a dedicated database within the chosen shared cluster. Database creation is not transactionally coupled to the control database, so reconcile after each external step.
3. Deny unneeded `CONNECT` privileges and review PUBLIC defaults, role inheritance, `CREATE` privileges, schemas, extensions and default privileges. Note that roles and some operations are cluster-wide; separate database names alone are insufficient. Only trusted provisioning credentials can create databases/roles or manage the cluster.
4. Initialize only the features requested by the owner and supported by pinned versions, including any required upstream Auth/Storage migrations. Associate the exact versions and dependency configuration with the project; do not mutate upstream-managed tables by hand.
5. Verify connection using project credentials, database ownership/grants, migration status and an actual scoped query. Fail visibly and retain step information if setup is partial. Clean up only resources with verified operation ownership, after checking for writes and dependency use; do not automatically destroy uncertain partial results.
6. Expose connection details only to authorized trusted runtimes. Provide rotation and revocation workflows. Show real connection limits/usage and relevant health, not credentials in logs.
7. Backup the new database according to the documented recovery workflow before declaring it suitable for important data. Avoid presenting a project as independent from host or cluster failures.

### 22.4 Switching projects in the single dashboard

The project selector changes the **entire authorized context**, not just the label on a page. For every request, authenticate the actor, resolve project ID to a server-side resource binding, authorize the requested operation, and select that project's approved connection or adapter. The browser must never supply an arbitrary database URL, host, privileged token or credential. Do not put database credentials or service keys in frontend JavaScript.

Associate query caches, backend connections, long-running SQL, live streams and operation IDs with the project that created them. Cancel or clearly retain in-flight queries when switching; a delayed A response must never render as B. Show the active project and database at the point of potentially destructive SQL. Test A/B switching in two tabs, slow responses, expiring sessions, mismatched project/resource IDs and attempts to reuse A credentials against B. Enforce access in the API and database; a selector or hidden button is not a security boundary.

**Exit:** One shared management UI controls two actual backend databases using scoped server-side access; both the UI and CLI can inspect the same project state. No per-project Studio frontend exists. If the pinned Studio code cannot be adapted safely, document the exact dependency and alternative, then ask the owner before abandoning the selected Studio-derived interface.

## 23. Identity, application compatibility and public access requirements

### 23.1 Independent app identity

Each application with managed Auth has its own identity realm, user records, sign-up policy, URL and signing configuration. A project without Auth has no Auth process. The platform owner signs in once to Hanoryx to manage all projects; that management login does not automatically authenticate them as a user inside every app. The owner also wants convenient use of their own apps: implement an explicit per-app owner account/invitation or a supported federation flow if verified. Do not assume shared passwords or claim SSO. Show which method works and any remaining steps.

Provision Auth using a supported deployment and the chosen project's database; keep its signing key and administrative credentials separate from other projects. Configure site URL, redirect allowlist, trusted proxy, secure email sender and registration settings per instance. Verify a regular app token cannot call management APIs. Demonstrate A allowing public registration while B does not. B must reject A's token even if email addresses match. Validate issuer, audience, signature, expiry and intended application at every relevant service. Plan asymmetric signing-key distribution/rotation where the chosen versions support it; cached JWT validation does not guarantee immediate revocation.

Before enabling public registration, prove confirmation, reset, delivery, rate limits, abuse handling and safe error messages. For development without email, display the disabled or limited behavior; do not claim email reset works. Test account deletion and revocation according to the actual Auth implementation. Social providers remain optional. Owner/admin accounts need a documented recovery method and secure initial bootstrap.

### 23.2 REST and Supabase compatibility

State separately whether an app can use direct PostgreSQL, PostgREST, Auth APIs, Storage APIs and a specific Supabase SDK version. It is acceptable for the first release to support a documented subset. A working table editor does not prove Supabase SDK compatibility. For each enabled API document base URL, authentication, roles, schemas, limits and unsupported endpoints. Configure RLS and grants together; table owners, privileged roles and service keys can bypass policies. Test app A against B across direct SQL, REST, RPC, Auth and Storage. Do not assume different JWT issuer strings alone enforce isolation without actual validation and keys.

### 23.3 Object storage capability

Prototype dedicated and, if warranted, shared Storage arrangements against the pinned release. For every project, map API identity, metadata database, bucket namespace and actual object path/S3 backend. Verify unauthorized list, read, write, delete, signed URL use, expired URLs, public bucket rules and cross-project credentials. Scope trusted Storage service credentials. If shared Storage cannot safely enforce the boundary, use a dedicated service per enabled project after measuring it, or mark the capability blocked; do not silently share unrestricted objects. A separate Storage service per enabled project is not a second Studio. Restart/redeploy and verify object persistence.

## 24. Provisioning, reconciliation and management API

### 24.1 Operation contract

Every mutable Hanoryx API action receives an authenticated actor and target; returns either a completed result or an operation ID; and records request ID, expected/observed resource state, relevant provider IDs, progress, final outcome and timestamps. Idempotency keys are scoped to actor, route and canonical request content; reusing a key for a different payload must fail. Avoid logging secret values, access tokens or full terminal output. Expose cancel as a request; only report canceled after the worker/provider confirms it.

Persist a plan of individual steps such as allocate identity, create database, initialize schema, start service and verify health. Use safe retries and per-resource locks. Before retrying an uncertain external action, inspect provider state using the operation's recorded idempotency/external IDs. On restart, resume or reconcile in-progress jobs. Distinguish `failed`, `partially applied`, `needs attention`, and `unknown`. Compensation is possible only for resources whose ownership and safe deletion are established. Never claim distributed operations are atomic.

Use explicit capabilities (`read`, `start`, `stop`, `restart`, `deploy`, `delete`, etc.) for every provider. Reject unsupported actions rather than faking success. Runtime observed state is provider-authoritative. Dashboard and CLI show the same operation state, errors and audit outcome. Test duplicate requests, concurrent operations on one resource, timeout after provider success, cancellation races and control-plane restart.

### 24.2 Host helper boundaries

The web service runs under an unprivileged account. Design any trusted helper with an authenticated local transport, narrowly specified request types, explicit allowlists, resource identity verification and auditable responses. No general root shell or arbitrary command template. Avoid handing the Docker socket to the UI or ordinary agent sessions. If the helper has Docker daemon authority, document that compromise can become host compromise and reduce who can call it. Protect helper socket paths and service credentials. A simple single-owner model is acceptable; elaborate enterprise RBAC is not required.

### 24.3 Import and existing resources

Discovery displays an unmanaged resource without changing it. Linking associates it with a Hanoryx project but grants no automatic mutation rights. Explicit management grants selected operations; owned resources are resources Hanoryx actually created and marked. For existing databases or services document identity, owner, permissions, dependencies, change plan and rollback. Never reset credentials, restart services, alter environment files, take ownership of data or migrate data as a side effect of discovery. Support explicit unlink without deleting the underlying resource. Test permissions separately for discovered, linked, managed and owned states.

## 25. Deployment contract and provider behavior

### 25.1 End-to-end local deployment

- Choose an authorized repository and exact immutable commit, build recipe, build execution location and runtime type. Validate paths and configuration. The user can initiate the same supported operation via dashboard or CLI.
- Perform build in a scoped environment with explicit secrets, no host Docker socket by default, finite CPU/memory/disk/time and concurrency. Capture bounded logs with best-effort secret redaction; never assume masking can catch every secret. Untrusted repository content cannot receive production credentials automatically.
- Produce a versioned artifact. Stage its runtime configuration and private route, launch through systemd or Docker, then check readiness and health. Report failed stages accurately. Promote only a healthy release; retain last working release where feasible.
- Show service state, build revision, endpoint, logs, restart behavior and operation ID. Keep running if browser disconnects or dashboard restarts. Deployment rollback reactivates a previous artifact where supported; data migration and external side effects are not automatically reversed.
- Do not expose a new app publicly without the owner's explicit route configuration. Preserve existing services, ports, DNS, certificates and proxy rules.

### 25.2 Cloudflare and GitHub

For a static site, show the build executor (Cloudflare, GitHub or Ubuntu), artifact owner, Cloudflare runtime product and actual deployment URL. Prefer a current, supported Cloudflare Worker/static asset integration when verified; do not hard-code a claim that Pages has disappeared. Provider product behavior, quotas and pricing can change. Check current docs during implementation and show any known charges before the owner provisions a paid resource.

Support dashboard and CLI initiated deployment through the same Hanoryx API. Also support an authorized GitHub-triggered path, either through authenticated Hanoryx webhooks or a verified provider-native integration. If provider-native builds are used, the dashboard must obtain and reconcile actual provider status and commit identity; native builds are not equivalent to Hanoryx processing each webhook. Verify whether a specific Cloudflare project supports both native Git integration and direct uploads before promising that combination. If not, expose a truthful supported workflow and record the tradeoff.

For Hanoryx webhooks, verify the HMAC against the raw body before processing, compare securely, authorize the repository and branch, record delivery ID and immutable commit, and deduplicate. A delivery ID alone is not a complete defense against replay under a different ID: document retention, validate event context and state, and use provider-supported replay mitigations. Handle duplicate, reordered and late deliveries without replacing a newer approved deployment. Avoid exposing the private management API simply to receive public webhooks; use a narrow authenticated ingress. Verify provider rollback behavior and never claim database rollback from a frontend rollback.

## 26. Reliable remote development and networking

### 26.1 Access and private previews

Inventory existing Tailscale, SSH and Cloudflare Tunnel configuration first. Management is private by default. Clearly distinguish tailnet-only Serve, public Funnel and explicit Cloudflare public routes. Private preview creation registers a verified workspace, owner, process/service identity and allowed port. Select upstream from this registration, not a user-supplied arbitrary URL or IP. Protect against SSRF, redirects to internal addresses, DNS rebinding and cross-project access. Support WebSockets, authentication, expiration, conflicting ports, cleanup and reconnect. Test an authorized owner and an unauthorized caller. Cloudflare access policies, Tailscale identity and login entitlements must be verified rather than assumed.

SSH and SFTP are required paths; use existing OpenSSH, restricted accounts and keys. A browser terminal, if delivered, needs authenticated PTY brokering, clear permission scope, resizing, bounded buffering and accurate disconnect/exit behavior. An unrestricted root terminal is not default. tmux may keep a shell running but does not guarantee survival of host failure. RDP remains a desired later feature: inspect display/session state and test an established solution when feasible, without forcing desktop installation.

### 26.2 Codex and CodeMachi

Inspect current official Codex interfaces and the actual CodeMachi repository before choosing an integration. Supported app-server transport and authentication must be verified at the pinned version; an accessible WebSocket is not by itself sufficient security or a promise of stable remote APIs. Evaluate a local server-side Codex process, safe private transport, identity and provider session semantics. Separate ChatGPT login entitlement from API-key billing and do not promise unlimited subscription usage. No assumption that existing CodeMachi exposes plugins, remote thread handling or exact event formats.

Create a session with owner, project, authorized workspace, provider thread ID, process state and retention policy. Start work on Ubuntu independently of the client. Stream actual provider events; persist before publishing only where durable replay is promised. Use monotonic sequence/cursors; enforce maximum output size and explicit retention. On disconnect, keep the job alive; on reconnect, authorize the same owner, replay from cursor and resume the live stream. Preserve and correctly route approvals. A cancellation request is pending until confirmed. After host reboot distinguish recovered conversation, interrupted process and unknown outcome; do not imply an in-flight command continued.

Run coding agents and repository builds with dedicated identities, limited workspace mounts, minimum required credentials and resource controls. Explicitly mediate root, Docker, production secrets and destructive commands; do not treat a normal container as a complete hostile-code sandbox. Worktrees are optional and must preserve dirty/uncommitted changes. Show current execution state, changed files and linked preview. Complete the standalone Codex workflow even if CodeMachi source is unavailable, then report the CodeMachi integration as blocked rather than fabricated. The owner can decide whether that blocker changes release scope.

## 27. Backup, secrets and operational recovery

### 27.1 Minimum recovery deliverables

Produce a documented, operator-runnable backup and restore process without a backup dashboard. Identify the PostgreSQL cluster version, per-project databases, role/grant definitions, required extensions, Auth metadata, Hanoryx control metadata, and exact object data locations. Handle secrets and encryption/signing keys as separate sensitive recovery material. Explain what each backup covers, its creation time, retention and permissions, how to verify integrity, and how consistency between database records and object data is achieved or what recovery gap remains.

Restore into a disposable environment without overwriting live databases: recover roles and grants as appropriate, extensions, project/control databases, object files, configuration and key references; start compatible app components; test login and a representative record/object. A `pg_dump` of an individual database does not automatically include cluster-wide roles, files, encryption keys or consistent cross-database snapshots. Decide and document how external provider state and Git repositories are recovered. Verify restores with actual commands and results; retain last successful restore date.

A second copy on the same machine is not protection against loss of that machine. Identify an off-host destination and its cost/credentials before storing irreplaceable data; do not provision a paid destination without approval. State explicitly if no off-host copy exists. Restore and backup errors must be visible. No unsupported promise of point-in-time recovery, zero data loss or automatic failover.

### 27.2 Secret delivery and rotation

Choose an established encryption/storage mechanism after comparing the host threat model and maintenance cost. Record who may create, update, distribute and revoke each secret. Keep plaintext out of logs, browser bundles, Git and routine API responses. On delivery to a trusted runtime, show where the copy is used; remove configuration and rotate at the provider when a credential leaks. Central deletion does not revoke copies already read by processes. Provide versioning, scoped access, masking and audit of access/distribution without recording values. Test missing key, invalid key, rotation failure and restore of encryption keys. A regional gateway is optional; show its latency and running cost, and keep direct calls available.

## 28. Product flows and concrete UI/API/CLI acceptance

For every delivered Hanoryx operation, define API request/response, CLI equivalent and UI action, including failure state. `--json` returns valid stable machine-readable data and meaningful nonzero exit status on errors. The parity requirement covers Hanoryx management actions; full CLI reproduction of every upstream interactive SQL editor function is not required.

| Workflow | Minimum observable outcome |
| --- | --- |
| Initialize | Dry-run shows changes; install then re-run preserves unrelated services; owner reaches the private dashboard. |
| New project | UI and CLI show one empty project with no per-project frontend or backend processes. |
| Add database | Operation ID, real separate DB and roles, readiness check, failure recovery and project association. |
| Switch database | A single dashboard shows actual A or B data; negative cross-project and stale-response tests pass. |
| App identity | A and B have independent users and sign-up policy; owner management access does not imply an app login. |
| Service management | Explicitly selected systemd service and container show real state, logs and controlled start/stop/restart. |
| Deployment | Real Ubuntu app and Cloudflare static site, manual and authorized Git trigger, provider status and failed build behavior. |
| Secrets | A trusted backend receives authorized secret; unauthorized caller and browser bundle do not. Rotation and provider revocation are described. |
| Coding | Real server-side work continues after client disconnect; replay, approval/cancel state and private preview verified. |
| Recovery | Restore into disposable environment and verify data, permissions, Auth and object references; record what remains outside backup. |
| Restart | Restart management plane; running workloads continue where supported and jobs reconcile. |

The UI must display progress, failures, stale data, unsupported capabilities, resource ownership and current project clearly. Include disk mounts, free capacity and filesystem warnings; avoid promising disk health when no reliable health telemetry is available. Provide bounded logs and actual CPU/memory figures where accessible. Unavailable metrics display as unavailable, not zero. Document necessary provider credentials and access without asking for secrets in chat or committing them to the repository.

## 29. Traceability: resolution of the 26 reviewed issues

The earlier review was architectural research, not live verification. The table converts each identified pothole into a requirement and identifies evidence; numbered issues are retained so none is silently dropped.

| # | Issue | Required resolution and proof |
| --- | --- | --- |
| 1 | Studio project switching | One shared UI; server-resolved project context, scoped credentials and concurrent/stale request tests (§22.4). |
| 2 | Auth separation | Independent configured app realms, signup settings and cross-token rejection; management identity separate (§23.1). |
| 3 | Project isolation | Distinct DBs/roles and authorization tests across SQL, REST, Auth and Storage (§4, §22–23). |
| 4 | Shared cluster failure domain | Capacity/connection budgets, admission limits and honest shared-outage disclosure (§16). |
| 5 | Partial provisioning | Durable step state, idempotency, reconciliation and ownership-safe compensation (§24). |
| 6 | Existing resource migration | Discovery, linking, management and ownership are distinct; migration requires explicit procedure (§24.3). |
| 7 | Agent arbitrary execution | Restricted workspace/process/credentials and resource controls, with no false container security guarantee (§26.2). |
| 8 | Host privilege | Unprivileged API and narrow helper; document effective Docker authority (§24.2). |
| 9 | Dangerous SQL editor | Server-side scoped project administration credential, active context and cross-project tests (§22.4). |
| 10 | Distributed secret revocation | Track delivery, rotate/revoke with provider; do not claim copies can be erased centrally (§27.2). |
| 11 | Webhook replay and builds | Verify HMAC, deduplicate, validate repository/ref/commit and sandbox builds; document replay limitations (§25). |
| 12 | Imported service trust | Explicit discovered/linked/managed/owned controls; no automatic mutation (§24.3). |
| 13 | Cloudflare product selection | Verify current Worker/static asset APIs; support real constraints, don't claim a product is permanently preferred (§25.2). |
| 14 | Build versus runtime | Store build executor, artifact, runtime and data locations separately (§25). |
| 15 | Provider deployment modes | Verify Git integration and direct upload compatibility per provider project; expose actual limitations (§25.2). |
| 16 | New Zealand latency | Show frontend, Auth, API and data locations; direct backend calls where chosen (§10, §25.2). |
| 17 | Private versus public sharing | Distinguish Serve, Funnel and Cloudflare routes; require explicit public action (§26.1). |
| 18 | Hardware constraints | Measure real host, processes and build peaks; budget connections, memory and concurrency (§5, §16). |
| 19 | Reachability | Endpoint registry includes host, protocol, audience, TLS, upstream and access policy; test callbacks/WebSockets (§14, §26). |
| 20 | Codex integration approach | Evaluate supported app-server/protocol before custom transport; pin and verify (§26.2). |
| 21 | Codex billing and login | Distinguish subscription login and API usage; verify entitlement and safe headless auth (§26.2). |
| 22 | Session persistence | Independently test disconnect continuity, event replay, reboot and interruption state (§26.2). |
| 23 | Unverified CodeMachi interfaces | Inspect actual source, prove standalone Codex first, then report verified adapter or blocker (§26.2). |
| 24 | Backups | Basic documented backup and tested restore, including roles, objects and keys; no dashboard (§27.1). |
| 25 | Upgrade blast radius | Pin versions, track per-project templates, test staged changes and do not auto-upgrade major PostgreSQL (§17). |
| 26 | Overbroad first milestone | Two-project proof and an early runnable deployment slice; preserve full agreed initial-release scope across later milestones (§18). |

A row is addressed as a requirement, not marked implemented. Each proof must be run on appropriate disposable environments and, where required, the real host/provider. A source-code mock alone does not pass a live acceptance gate.

## 30. Decision log, assumptions and evidence record

**Owner-decided:** single shared Studio-derived management experience; no full Supabase stack or Studio per project; lightweight projects; one separate PostgreSQL database per enabled backend project on shared PostgreSQL by default; separate application identity and owner management login; on-demand capabilities; Ubuntu and Cloudflare deployment; basic tested backup and restore without backup product. The owner wants convenient access to their own applications, but the exact supported owner-login/federation method is unresolved. The six original answers do not grant permission to provision paid Cloudflare services or publicly expose management.

**Engineering proposals requiring proof:** shared PostgreSQL cluster role compatibility; individual Auth/PostgREST processes where needed; optional shared Storage; Studio component extraction and its server-side adapters; chosen HTTP framework, secrets system, gateway, build sandbox and Codex protocol. These may be changed within the owner's decisions after evidence; do not silently trade away independent app identity, database separation or the single shared dashboard.

**Not yet known:** actual server CPU, RAM availability, SSD size, drive health, versions, ports, existing deployments, source repositories, CodeMachi interfaces, credentials, network topology, per-project memory and Cloudflare integration entitlements. The user reported 16 TB of extra HDD capacity and 16 GB RAM in prior discussion; verify actual configuration. Do not infer redundancy or usable free space from raw capacity. No live implementation or isolation test is represented as complete by this document.

**Release evidence record:** keep a dated matrix with component version/digest and source, environment, command/test, actor or test role, expected behavior, actual result, logs with secrets redacted, open limitation and next action. Record actual cost and duration where measured. If access is unavailable, continue safe independent development and explicitly mark the affected acceptance result blocked. Ask the owner only for the missing consequential decision, access or authorization; never manufacture successful evidence.
