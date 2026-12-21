# Private Ubuntu services

Use Ubuntu x86_64 with rootless Podman, a mounted /srv/storage, systemd user sessions, OpenSSL, GnuPG, Python 3, curl and the pinned images. Build the dashboard with Node 24 (`npm ci && npm run build:server`) and the binary with Rust 1.93.1 or newer (`cargo build -j2 --release --locked --manifest-path server/Cargo.toml`). Transfer server-dist, deploy/ubuntu and the Linux binary to the host preserving paths.

For a new installation, first reserve loopback ports 7480–7483. Create the dedicated hx-runtime account with home /home/hx-runtime, subordinate UID/GID ranges and nologin shell. Enable linger with `sudo loginctl enable-linger hx-runtime`. Grant traversal on /srv/storage/data and ownership of the new 0700 directory /srv/storage/data/hanoryx-cloud to this account. The runtime uses PostgreSQL's named volume hx-data. Do not reuse another site's network or volumes.

Load the [pinned images](../../proof/m1/stack.py) into that account's rootless Podman store via `podman save --format oci-archive IMAGE | sudo -Hu hx-runtime env XDG_RUNTIME_DIR=/run/user/$(id -u hx-runtime) podman load` from /tmp. Check the resulting image IDs against [host.rs](../../server/src/runtime/host.rs). The OCI archive conversion changes PostgREST's image ID. There is no automatic pull.

From the release root, run the following. The control installer dry-runs before activating a checksummed release. Enable backups after adding the first database.

```sh
sudo bash deploy/ubuntu/install-runtime.sh server/target/release/hanoryx-cloud
bash deploy/ubuntu/release.sh
sudo bash deploy/ubuntu/install-backup.sh
```

The system service hanoryx-cloud uses a dynamic UID. Its SQLite state is in /var/lib/hanoryx-cloud. Owner and runtime tokens are independent root-only files in /etc/hanoryx-cloud. Replace the owner token with 32 random bytes encoded as hex and restart hanoryx-cloud to invalidate all management logins. The user service hanoryx-runtime owns a private gateway and Podman containers. Its private state and the Podman environment include plaintext service credentials. Limit host and runtime account access. User-defined website credentials use systemd-creds --user. SITE_PASSWORD protects private previews. The app wizard also accepts explicit references to other single-line project secrets for container environment variables.

## Console access

Keep the dashboard and gateways on loopback. Use the Tailscale tunnel described in the [project guide](../../README.md). On the configured production host, enable the console tunnel with `sudo systemctl enable --now hanoryx-cloud-tunnel`. Verify `https://console.hanoryx.com/healthz` returns OK and unauthenticated requests to `/api/v1/projects` return 401. Keep mail and application ports private. Verify a fresh Tailscale SSH login before denying SSH on other interfaces.

For this host, create the Proton Mail project once and run `sudo bash deploy/ubuntu/install-hosting.sh PROJECT_UUID` after the runtime install. The installer expects adventnl's existing task-set-proton-bridge user unit. It installs a fixed sudoers allowlist for the Bridge helper, configures the project binding and enables Podman's user restart service. Reinstall the helpers when updating them. The runtime expects hosting.py, repository.py and bridge.py in /opt/hanoryx-cloud/runtime. Repository inspection needs HTTPS to api.github.com and raw.githubusercontent.com and is subject to GitHub rate limits. Neither Bridge data nor new Podman app volumes are covered by the existing cluster backup.

## Recovery

The timer runs at 03:20 UTC plus up to 15 minutes and keeps the newest 14 scheduled archives. Check `systemctl status hanoryx-backup.service` and `systemctl list-timers hanoryx-backup.timer`. Manual archives are retained separately.

```sh
sudo bash /opt/hanoryx-cloud/runtime/backup.sh
sudo bash /opt/hanoryx-cloud/runtime/verify-backup.sh /srv/storage/backups/hanoryx-cloud/ARCHIVE.tar.gpg
```

The encrypted archive contains cluster roles with password hashes, project dumps including Auth and Storage metadata, a SQLite snapshot without sessions, runtime bindings, signing keys, site releases, encrypted website credentials and object files. Preserve /etc/hanoryx-cloud/backup-key separately. Website credentials require the original systemd credential key and user identity or re-entry after recovery. Preserve deployment sources and images separately. Management tokens can be regenerated.

The verifier restores into a temporary network-isolated PostgreSQL 17 cluster. It checks grants, control metadata, bindings and object directories, then removes only its disposable resources. For the workspace fixture, pass the project UUID as argument two and supply its login JSON on stdin to exercise isolated Auth and Storage too. This requires a snapshot containing the test note and file from tests/workspace.mjs.

For recovery to another host, verify the archive first. Use a fresh cluster, restore roles before per-database dumps and reapply the default database CONNECT restrictions as in verify-backup.sh. Restore control.sqlite3 and state while management is offline. Remap file ownership to the new rootless account before enabling services. Recreate matching containers with the recovered credentials, reconcile assigned ports and validate app login and reads before routing traffic. Never restore over running data.

The backup reads databases, control metadata and files at different times. Quiesce writes before a consistency-sensitive snapshot. No off-host destination, point-in-time recovery or full replacement-host restore has been verified.
