#!/usr/bin/env bash
set -euo pipefail
umask 077
test "$EUID" = 0
mountpoint -q /srv/storage
cd /srv/storage/backups
install -d -m0700 hanoryx-cloud
cd hanoryx-cloud
exec 9>/run/lock/hanoryx-backup
flock -n 9
key=/etc/hanoryx-cloud/backup-key
if ! test -s "$key"; then
  if compgen -G '*.gpg' >/dev/null; then echo "Restore backup-key first" >&2; exit 1; fi
  openssl rand -hex 32 > "$key"
fi
uid=$(id -u hx-runtime)
pg() { (cd /tmp && sudo -n -Hu hx-runtime env XDG_RUNTIME_DIR="/run/user/$uid" podman exec hx-db "$@" -U postgres); }
work=$(mktemp -d ./stage.XXXXXXXX)
trap 'rm -rf -- "$work"' EXIT
pg pg_dumpall --roles-only > "$work/roles.sql"
pg psql -At -d postgres -c "select datname from pg_database where not datistemplate and datname <> 'postgres'" > "$work/databases"
dumps=()
while read -r db <&3; do
  dumps+=("$db.dump")
  [[ "$db" =~ ^p[0-9a-f]{32}$ ]]
  pg pg_dump -Fc -C -d "$db" > "$work/$db.dump"
done 3< "$work/databases"
python3 - "$work/control.sqlite3" <<'PY'
import sqlite3,sys
src=sqlite3.connect('file:/var/lib/hanoryx-cloud/control.sqlite3?mode=ro',uri=True)
out=sqlite3.connect(sys.argv[1])
src.backup(out)
out.execute("DELETE FROM sessions")
out.commit()
out.close()
PY
archive=$(date -u +%Y%m%dT%H%M%SZ).tar.gpg
if [[ ${1:-} == --daily ]]; then archive="daily-$archive"; fi
tar -cf - -C "$PWD/$work" roles.sql databases control.sqlite3 "${dumps[@]}" \
 -C /home/hx-runtime state -C /srv/storage/data hanoryx-cloud |
 gpg --batch --pinentry-mode loopback --passphrase-file "$key" --symmetric --cipher-algo AES256 -o "$work/backup"
gpg --batch --pinentry-mode loopback --passphrase-file "$key" --decrypt "$work/backup" | tar -tf - >/dev/null
mv "$work/backup" "$archive"
printf 'Saved %s/%s\n' "$PWD" "$archive"
if [[ ${1:-} == --daily ]]; then
  python3 - <<'PY'
import pathlib,re
archives=sorted(p for p in pathlib.Path('.').glob('daily-*.tar.gpg') if re.fullmatch(r'daily-\d{8}T\d{6}Z\.tar\.gpg',p.name))
for stale in archives[:-14]:
    stale.unlink()
PY
fi
