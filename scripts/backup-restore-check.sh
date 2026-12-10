#!/usr/bin/env bash
# Restore-check one Waymark backup (#645, #758; docs/process/RUNNING.md, "Backups").
# Decrypts the weekly artifact, restores it into a throwaway Postgres in Docker, and checks that
# every table holds as many rows as the archive itself says. Nothing leaves this machine, and the
# container and the decrypted dump are removed at the end, pass or fail.
#
#   scripts/backup-restore-check.sh waymark-prod-<date>.dump.age waymark-backup.key [major]
#
# Needs bash, age and a running Docker. [major] is the dump's Postgres version (the backup run's
# log says it; 17 today). Exits 0 when every table matches, 1 otherwise.
set -euo pipefail

file=${1:?usage: $0 <file.dump.age> <age key file> [postgres major, default 17]}
key=${2:?usage: $0 <file.dump.age> <age key file> [postgres major, default 17]}
major=${3:-17}
# Docker Hub limits anonymous pulls; AWS's public mirror of the same official image doesn't.
image=${POSTGRES_IMAGE:-public.ecr.aws/docker/library/postgres:$major}

for tool in age docker; do
  command -v "$tool" >/dev/null || { echo "This needs $tool on the PATH." >&2; exit 1; }
done
[ -r "$file" ] || { echo "Can't read $file." >&2; exit 1; }
[ -r "$key" ] || { echo "Can't read the key, $key." >&2; exit 1; }

work=$(mktemp -d)
name="waymark-restore-$$"
cleanup() {
  docker rm -f "$name" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT

if ! age -d -i "$key" -o "$work/prod.dump" "$file" 2>/dev/null; then
  echo "Couldn't decrypt $file: the wrong key, or a damaged download." >&2
  exit 1
fi

docker run -d --name "$name" -e POSTGRES_PASSWORD=restore -v "$work:/w" "$image" >/dev/null
# Over TCP, so the wait ends on the real server, not the one the image runs while it sets up.
psql_() { docker exec "$name" psql -h 127.0.0.1 -U postgres -X -q -v ON_ERROR_STOP=1 "$@"; }
for _ in $(seq 60); do
  psql_ -c 'select 1' >/dev/null 2>&1 && break
  sleep 1
done
psql_ -c 'select 1' >/dev/null 2>&1 || { echo "The throwaway Postgres didn't start." >&2; exit 1; }

if ! docker exec "$name" pg_restore --list /w/prod.dump >/dev/null 2>&1; then
  echo "The decrypted file isn't a Postgres $major dump (or needs a newer pg_restore)." >&2
  exit 1
fi

# The roles a Supabase project has, which its policies and grants name.
psql_ -c "do \$\$ declare r text; begin
  foreach r in array array['anon','authenticated','service_role','authenticator',
    'supabase_admin','supabase_auth_admin','supabase_storage_admin','dashboard_user'] loop
    if not exists (select from pg_roles where rolname = r) then
      execute format('create role %I nologin', r);
    end if;
  end loop; end \$\$;"

# Some of Supabase's own objects (extensions, its admin functions) won't restore here. They are
# counted, not fatal: what this checks is that the data comes back.
docker exec "$name" pg_restore -h 127.0.0.1 -U postgres -d postgres --no-owner --no-privileges \
  /w/prod.dump 2>"$work/errors.log" || true
errors=$(grep -c '^pg_restore: error' "$work/errors.log" || true)

# Rows per table as the archive holds them: each COPY block's lines up to its end marker.
docker exec "$name" pg_restore -f - --data-only /w/prod.dump |
  awk '/^COPY / { t = $2; n = 0; next } t != "" && /^\\\.$/ { print t, n; t = ""; next } t != "" { n++ }' \
    >"$work/archive.txt"

[ -s "$work/archive.txt" ] || { echo "The archive holds no table data." >&2; exit 1; }

bad=0
printf '%-44s %10s %10s\n' table archive restored
while read -r table want; do
  got=$(psql_ -At -c "select count(*) from $table" 2>/dev/null || echo missing)
  mark=''
  [ "$got" = "$want" ] || { mark='  <-- differs'; bad=1; }
  printf '%-44s %10s %10s%s\n' "$table" "$want" "$got" "$mark"
done <"$work/archive.txt"

echo "pg_restore reported $errors error(s); the first few, if any:"
grep '^pg_restore: error' "$work/errors.log" | head -5 || true
if [ "$bad" -eq 0 ]; then
  echo "PASS: every table restored with all its rows."
else
  echo "FAIL: some tables differ (above)." >&2
  exit 1
fi
