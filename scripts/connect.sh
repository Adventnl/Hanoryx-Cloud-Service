#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/transport.sh"
if [[ ${1:-} == --copy-token ]]; then
  token=$(ssh "${ssh_args[@]}" "$target" 'sudo -n cat /etc/hanoryx-cloud/owner-token')
  [[ $token =~ ^[0-9a-f]{64}$ ]] || exit 1
  printf '%s' "$token" | pbcopy
  exit
fi
ports=(7480 7481 7483 1143 1025)
if [[ ${1:-} == --only ]]; then shift; [[ $# -gt 0 ]] || exit 2; ports=("$1"); shift; fi
if [[ ${1:-} == --mail ]]; then ports=(1143 1025); shift; fi
for port in "${ports[@]}" "$@"; do
  [[ $port =~ ^[1-9][0-9]{0,4}$ && $port -le 65535 ]] || exit 2
  ssh_args+=(-L "127.0.0.1:$port:127.0.0.1:$port")
done
exec ssh "${ssh_args[@]}" -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -N "$target"
