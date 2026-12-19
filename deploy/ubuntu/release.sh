#!/usr/bin/env bash
set -euo pipefail
release=$(mktemp -d)
trap 'rm -rf -- "$release"' EXIT
install -D -m0755 server/target/release/hanoryx-cloud "$release/bin/hanoryx-cloud"
cp -R server-dist "$release/dashboard"
install -m0644 deploy/ubuntu/hanoryx-cloud.service "$release/"
(
 cd "$release"
 find bin dashboard hanoryx-cloud.service -type f -print0 | sort -z | xargs -0 sha256sum > SHA256SUMS
)
bash deploy/ubuntu/install.sh --dry-run "$release"
sudo -n bash deploy/ubuntu/install.sh "$release"
