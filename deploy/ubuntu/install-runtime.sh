#!/usr/bin/env bash
set -euo pipefail
bin=$(realpath "${1:?Provide path to built binary}")
cd "$(dirname "$0")"
user=hx-runtime
home=/home/$user
uid=$(id -u "$user")
test "$(getent passwd "$user" | cut -d: -f6)" = "$home"
test "$EUID" = 0
umask 077
install -d -m0755 /opt/hanoryx-cloud/runtime
install -d -m0700 /etc/hanoryx-cloud
install -d -m0700 -o "$user" -g "$user" "$home/state" "$home/.config/systemd" "$home/.config/systemd/user"
if ! test -e /etc/hanoryx-cloud/runtime-token; then
  openssl rand -hex 32 > /etc/hanoryx-cloud/runtime-token
fi
install -m0400 -o "$user" /etc/hanoryx-cloud/runtime-token "$home/runtime-token"
install -m0644 hanoryx-runtime.service "$home/.config/systemd/user/"
install -m0755 hosting.py repository.py /opt/hanoryx-cloud/runtime/
install -m0755 "$bin" /opt/hanoryx-cloud/runtime/new
mv -T /opt/hanoryx-cloud/runtime/{new,hanoryx-cloud}
cd /tmp
run_user() { sudo -n -Hu "$user" env XDG_RUNTIME_DIR="/run/user/$uid" systemctl --user "$@"; }
run_user daemon-reload
run_user enable hanoryx-runtime
run_user restart hanoryx-runtime
run_user is-active hanoryx-runtime
