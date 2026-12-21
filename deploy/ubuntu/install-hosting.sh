#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
[[ $1 =~ ^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$ ]]
dir=/opt/hanoryx-cloud/runtime
install -m755 hosting.py repository.py bridge.py "$dir/"
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
echo "hx-runtime ALL=(adventnl) NOPASSWD: $dir/bridge.py status, $dir/bridge.py check, $dir/bridge.py start, $dir/bridge.py restart, $dir/bridge.py stop" > "$tmp"
visudo -cf "$tmp"
install -m440 "$tmp" /etc/sudoers.d/hanoryx-bridge
echo "$1" > "$tmp"
install -m644 "$tmp" /etc/hanoryx-hosting
cd /
sudo -Hu hx-runtime env XDG_RUNTIME_DIR=/run/user/$(id -u hx-runtime) systemctl --user enable podman-restart.service
