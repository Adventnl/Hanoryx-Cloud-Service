#!/usr/bin/env bash
set -euo pipefail
umask 077
test "$EUID" = 0
script_dir=$(dirname "$(realpath "$0")")
exec 4<&0
exec </dev/null
archive=$(realpath "${1:?Expected the encrypted archive path}")
image=8164afa59e26be9f78959e538d6c9da8553d67e601d8ebd0d5e9cbf558c3986e
uid=$(id -u hx-runtime)
cd /tmp
work=$(mktemp -d /srv/storage/backups/hx-restore.XXXXXXXX)
container=""
pod() { sudo -n -Hu hx-runtime env XDG_RUNTIME_DIR="/run/user/$uid" podman "$@"; }
cleanup() {
  if [[ -n $container ]]; then pod rm -fv "$container" >/dev/null; fi
  rm -rf -- "$work"
}
trap cleanup EXIT
gpg --batch --pinentry-mode loopback --passphrase-file /etc/hanoryx-cloud/backup-key --decrypt "$archive" | tar -xf - -C "$work" --no-same-owner
container=$(pod run -d --network none --memory 512m --pull=never --env POSTGRES_HOST_AUTH_METHOD=trust "$image")
sql() { pod exec -i "$container" psql -XAtq -v ON_ERROR_STOP=1 -U postgres "$@"; }
for i in {1..40}; do if sql -c 'SELECT 1' &>/dev/null; then break; fi; sleep .5; done
sed '/^CREATE ROLE postgres;/d' "$work/roles.sql" | sql
sql -c 'REVOKE CONNECT ON DATABASE postgres, template1 FROM PUBLIC'
while read -r db <&3; do
  [[ "$db" =~ ^p[0-9a-f]{32}$ ]]
  pod exec -i "$container" pg_restore -U postgres -C -e -d postgres < "$work/$db.dump"
  test "$(sql -d "$db" -c "set role ${db}_sql;select current_database()")" = "$db"
  test "$(sql -c "select count(*) from pg_roles where rolname ~ '^p[0-9a-f]{32}_sql$' and rolname != '${db}_sql' and has_database_privilege(rolname,'$db','connect')")" = 0
  sql -d "$db" -c "select '$db',count(*) from pg_tables where schemaname='app'"
  if [[ $(sql -d "$db" -c "select to_regclass('auth.users') is not null") = t ]]; then
    sql -d "$db" -c "select 'Users',count(*) from auth.users"
  fi
  if [[ $(sql -d "$db" -c "select to_regclass('storage.objects') is not null") = t ]]; then
    sql -d "$db" -c "select 'Objects',count(*) from storage.objects"
    test -d "$work/hanoryx-cloud/$db"
  fi
done 3< "$work/databases"
python3 - "$work" <<'PY'
import json,sys,sqlite3,pathlib
root=pathlib.Path(sys.argv[1])
db=sqlite3.connect(root/'control.sqlite3')
assert db.execute("pragma integrity_check").fetchone()==("ok",)
for name in (root/'databases').read_text().splitlines():
    ident=db.execute("select id from projects where replace(id,'-','')=?",(name[1:],)).fetchone()[0]
    state=json.loads((root/'state'/(ident+'.json')).read_text())
    assert state["db"]==name and len(state["key"])==64
print("Control store, project bindings and signing material verified")
PY
if [[ -n ${2:-} ]]; then python3 "$script_dir/verify-workspace.py" "$work" "$container" "$2" <&4; fi
