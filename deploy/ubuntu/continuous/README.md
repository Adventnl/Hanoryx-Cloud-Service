# Continuous hosting

Run `scripts/hx onboard OWNER/REPO` from the management Mac. The server needs the Hanoryx hosting runtime, rootless Podman, the console CLI and an authenticated GitHub CLI for adventnl with repository and Actions read access. Trust the repository and everyone who can change main. A release can read the project's persistent data.

The installer resolves a profile from [apps.json](apps.json) or the repository's `.hanoryx.json` at main. Use the inner object in apps.json as the file format. Keep credentials out of this file. The installer verifies the hostname and loopback port against the active hanoryx-cloud-tunnel journal. DNS, tunnel ingress and Access policy must already exist. Missing route evidence stops onboarding. The console hostname is reserved. Changing the profile requires running onboarding again. A container at the same commit is retained unless its profile or bridge code changes.

The named workflow must run on push to main. Upload an Actions artifact named `ARTIFACT-FULL_SHA` containing `ARTIFACT.tar.gz`. The tar root must contain exactly the Linux amd64 executable, listed assets and REVISION containing the full commit SHA. The runtime uses Node 22 on Debian bookworm, starts the executable with the profile arguments, and bridges its internal loopback port to container port 8080. The host publishes only the selected IPv4 loopback port. HTTP probes use the public Host header. Choose a dedicated port and a health check that verifies authentication where applicable.

The system timer polls the latest push. Failed builds, superseded revisions and invalid artifacts leave the active container alone. Failed startup probes restore the previous container. Rollback does not revert changes to /data. Volumes and cached images need separate backup and retention planning. This contract does not provision database services.

Use `scripts/hx status PROJECT_UUID` to see the current commit tag and port. On Ubuntu inspect subscription history with `journalctl -u "hx-sync-$(systemd-escape owner/repo).service"` using the lowercase repository name. Disable the corresponding timer before manually replacing the workload.

## Wiki access and diagnostics

The browser tunnel uses 127.0.0.1:7466. The Cloudflare Worker at https://mcp.hanoryx.com/mcp routes through its existing private VPC binding to 127.0.0.1:7465. Both ports are loopback-only. The MCP relay requires a separate read-only bearer credential. It accepts initialization, ping, tool discovery and calls to wiki_context, wiki_search and wiki_read. The native MCP credential stays inside the container.

Run `scripts/hx wiki-codex PROJECT_UUID` on a trusted Mac to register the read-only endpoint for new Codex sessions. The helper writes a private headers file in CODEX_HOME and leaves any conflicting server configuration untouched. Re-run after rotating Athenaeum credentials. The browser key is separate.

Metrics cover the last hour of origin traffic or the time since startup, whichever is shorter. CPU and memory come from the container cgroup. The 40 most recent API requests and errors retain only time, method, route category, status and duration. Health probes are included. Cloudflare Access redirects and client network failures before the origin are invisible here. The deployment timer keeps the last 20 build status transitions and links to the associated GitHub Actions runs.

Use `scripts/release-dashboard` to publish console UI changes with the current server binary and standard rollback checks. Verify with `npm run test:server`, `python3 tests/continuous.py`, `python3 tests/hosting.py` and `node tests/wiki-relay.mjs`.
