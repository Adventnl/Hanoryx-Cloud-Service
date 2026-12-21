#!/usr/bin/env bash
set -euo pipefail

usage() {
  printf 'Usage: %s [--dry-run] RELEASE_DIRECTORY\n' "${0##*/}" >&2
  exit 2
}

dry_run=0
if [[ ${1:-} == --dry-run ]]; then
  dry_run=1
  shift
fi
[[ $# == 1 ]] || usage
release=$(realpath "$1")
root=/opt/hanoryx-cloud
config=/etc/hanoryx-cloud
service=hanoryx-cloud.service
unit="/etc/systemd/system/$service"
health=http://127.0.0.1:7480/healthz

[[ -r /etc/os-release ]] || exit 1
source /etc/os-release
[[ $ID == ubuntu && $(uname -m) == x86_64 ]] || {
  printf 'This release requires Ubuntu x86_64.\n' >&2
  exit 1
}
for command in curl openssl sha256sum systemctl ss flock; do
  command -v "$command" >/dev/null || { printf 'Missing command %s\n' "$command" >&2; exit 1; }
done
[[ -x "$release/bin/hanoryx-cloud" && -f "$release/dashboard/index.html" && -d "$release/dashboard/assets" && -f "$release/$service" ]]
if [[ -n $(find "$release" ! -type d ! -type f -print -quit) ]]; then
  printf 'Release must contain only regular files and directories.\n' >&2
  exit 1
fi
(
  cd "$release"
  sha256sum --check --strict --status SHA256SUMS
)
"$release/bin/hanoryx-cloud" --version
revision=$(sha256sum "$release/SHA256SUMS")
revision=${revision%% *}
target="$root/releases/$revision"

if [[ -e "$unit" && ! -L "$root/current" ]]; then
  printf 'An existing unit uses the name %s.\n' "$service" >&2
  exit 1
fi
if ! systemctl is-active --quiet "$service" && [[ -n $(ss -ltnH '( sport = :7480 )') ]]; then
  printf 'Port 7480 is in use.\n' >&2
  exit 1
fi
if (( dry_run )); then
  printf 'Install %s in %s\n' "$service" "$target"
  printf 'Preserve the owner token in %s and workspace data under /var/lib/hanoryx-cloud\n' "$config"
  printf 'Listen on 127.0.0.1:7480 and enable the unit at boot\n'
  exit 0
fi
[[ $EUID == 0 ]] || { printf 'Installation requires root.\n' >&2; exit 1; }
exec 9>/run/lock/hanoryx-cloud-install
flock -x 9
umask 077
install -d -m 0755 "$root" "$root/releases"
install -d -m 0700 "$config"

stage=""
token_tmp=""
cleanup() {
  [[ -z "$stage" ]] || rm -rf -- "$stage"
  [[ -z "$token_tmp" ]] || rm -f -- "$token_tmp"
  rm -f -- "$root/.current.new"
}
trap cleanup EXIT

if [[ ! -e "$config/owner-token" ]]; then
  token_tmp=$(mktemp "$config/.owner-token.XXXXXX")
  openssl rand -hex 32 > "$token_tmp"
  mv -T -- "$token_tmp" "$config/owner-token"
  token_tmp=""
fi
if [[ ! -d "$target" ]]; then
  stage=$(mktemp -d "$root/releases/.stage.XXXXXX")
  install -d -m 0755 "$stage/bin"
  install -m 0755 "$release/bin/hanoryx-cloud" "$stage/bin/hanoryx-cloud"
  cp -R -- "$release/dashboard" "$stage/dashboard"
  find "$stage/dashboard" -type d -exec chmod 0755 {} +
  find "$stage/dashboard" -type f -exec chmod 0644 {} +
  install -m 0644 "$release/$service" "$stage/$service"
  install -m 0644 "$release/SHA256SUMS" "$stage/SHA256SUMS"
  (cd "$stage" && sha256sum --check --strict --status SHA256SUMS)
  chmod 0755 "$stage"
  mv -T -- "$stage" "$target"
  stage=""
fi
previous=$(readlink "$root/current" || true)

check_health() {
  curl --fail --silent --noproxy '*' --max-time 2 "$health" >/dev/null
}

activate() {
  local path=$1
  ln -s -- "$path" "$root/.current.new" || return 1
  mv -Tf -- "$root/.current.new" "$root/current" || return 1
  install -m 0644 "$path/$service" "$unit" || return 1
  systemctl daemon-reload
}

if [[ "$previous" == "$target" ]] && cmp -s "$target/$service" "$unit" &&
   systemctl is-active --quiet "$service" && check_health; then
  systemctl enable --quiet "$service"
  printf 'Hanoryx Cloud is running at %s\n' "$health"
  exit 0
fi

if activate "$target" && systemctl restart "$service"; then
  for attempt in {1..10}; do
    if systemctl is-active --quiet "$service" && check_health; then
      systemctl enable --quiet "$service"
      printf 'Hanoryx Cloud is running at %s\n' "$health"
      exit 0
    fi
    sleep 1
  done
fi

printf 'Health check failed. Inspect journalctl -u %s.\n' "$service" >&2
if [[ -n "$previous" ]]; then
  activate "$previous"
  systemctl restart "$service"
else
  systemctl stop "$service"
fi
exit 1
