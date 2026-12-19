#!/usr/bin/env bash
set -euo pipefail
ssh_args=(-o BatchMode=yes -o ConnectTimeout=10 -o StrictHostKeyChecking=yes
  -o PreferredAuthentications=publickey -o KexAlgorithms=mlkem768x25519-sha256)
ts=/Applications/Tailscale.app/Contents/MacOS/Tailscale
if [[ -x $ts ]]; then ssh_args+=(-o "ProxyCommand=$ts nc %h %p"); fi
if [[ ${1:-} == --copy-token ]]; then
  token=$(ssh "${ssh_args[@]}" hanorxy 'sudo -n cat /etc/hanoryx-cloud/owner-token')
  [[ $token =~ ^[0-9a-f]{64}$ ]] || { printf 'The owner token is unavailable.\n' >&2; exit 1; }
  printf '%s' "$token" | pbcopy
  exit
fi
printf 'Open http://127.0.0.1:7480/ after the connection opens.\n'
exec ssh "${ssh_args[@]}" -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -C -N \
  -L 127.0.0.1:7480:127.0.0.1:7480 \
  -L 127.0.0.1:7481:127.0.0.1:7481 \
  -L 127.0.0.1:7483:127.0.0.1:7483 hanorxy
