# Install the Ubuntu control plane

Build the frontend with Node 24 and the executable with Rust 1.93.1 or newer. Compile for Ubuntu x86_64 on a development or CI runner with a compatible glibc. The installer consumes the executable and static assets.

```sh
npm ci
npm run build:server
cargo build --release --locked --manifest-path server/Cargo.toml

release=$(mktemp -d)
install -D -m 0755 server/target/release/hanoryx-cloud "$release/bin/hanoryx-cloud"
cp -R server-dist "$release/dashboard"
install -m 0644 deploy/ubuntu/hanoryx-cloud.service "$release/"
(
  cd "$release"
  find bin dashboard hanoryx-cloud.service -type f -print0 |
    sort -z | xargs -0 sha256sum > SHA256SUMS
)
```

Transfer the release and the checked-out `deploy/ubuntu/install.sh` to the Ubuntu host. Run the preflight, then install.

```sh
bash install.sh --dry-run "$release"
sudo bash install.sh "$release"
systemctl is-active hanoryx-cloud.service
systemctl is-enabled hanoryx-cloud.service
curl --noproxy '*' --fail http://127.0.0.1:7480/healthz
```

The service listens on loopback. Use SSH forwarding for the dashboard. The installer checks the artifact, reuses a healthy identical release and restores the previous release if a new startup fails. Inspect startup errors with `sudo journalctl -u hanoryx-cloud.service -n 50 --no-pager`.

- `/opt/hanoryx-cloud/current` points to the installed release.
- `/var/lib/hanoryx-cloud/control.sqlite3` holds projects, workspace creation operations and hashed sessions. Use SQLite's online backup API for a consistent copy while the service is running.
- `/etc/hanoryx-cloud/owner-token` is a root-readable management credential. Store a separate protected copy if needed for recovery. To revoke access, replace it with a fresh 32-byte random hex token under the same permissions and restart the unit. Existing browser sessions then require a new sign-in.

To take the dashboard offline, use `sudo systemctl disable --now hanoryx-cloud.service`. The release, database and credential remain available for recovery or reinstallation.
