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

The system service hanoryx-cloud uses a dynamic UID. Its SQLite state is in /var/lib/hanoryx-cloud. Owner and runtime tokens are independent root-only files in /etc/hanoryx-cloud. Replace the owner token with 32 random bytes encoded as hex and restart hanoryx-cloud to invalidate all management logins. The user service hanoryx-runtime owns a private gateway and Podman containers. Its private state and the Podman environment include plaintext service credentials. Limit host and runtime account access. User-defined website credentials use systemd-creds --user. Only SITE_PASSWORD currently has a runtime consumer.

## Console access

Push console changes to Git, deploy the pushed revision to Hanoryx, and verify the browser flow at https://console.hanoryx.com/. The Worker reaches the loopback management service through Cloudflare Workers VPC. The owner session or bearer token is required for management API requests.

Deploy Worker changes from the repository root and verify that unauthenticated management requests return HTTP 401.

```sh
npx wrangler deploy --config deploy/cloudflare/wrangler.jsonc
curl --fail https://console.hanoryx.com/healthz
curl -sS -o /dev/null -w '%{http_code}\n' https://console.hanoryx.com/api/v1/projects
```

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
