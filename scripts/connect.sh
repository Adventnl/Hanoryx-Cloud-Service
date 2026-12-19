#!/usr/bin/env bash
set -euo pipefail
ssh_args=(-o BatchMode=yes -o ConnectTimeout=10)
ts=/Applications/Tailscale.app/Contents/MacOS/Tailscale
if [[ -x $ts ]]; then ssh_args+=(-o "ProxyCommand=$ts nc %h %p"); fi
if [[ ${1:-} == --copy-token ]]; then
  ssh "${ssh_args[@]}" hanorxy 'sudo -n cat /etc/hanoryx-cloud/owner-token' | pbcopy
  exit
fi
ssh "${ssh_args[@]}" hanorxy 'hostname; id -un'
printf 'Open http://127.0.0.1:7480/ while this connection is open.\n'
exec ssh "${ssh_args[@]}" -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -C -N \
  -L 127.0.0.1:7480:127.0.0.1:7480 \
  -L 127.0.0.1:7481:127.0.0.1:7481 \
  -L 127.0.0.1:7483:127.0.0.1:7483 hanorxy
