#!/usr/bin/env bash
# Builds the database from the migrations in a throwaway Postgres and checks
# who can see and change what. Needs Postgres on this machine, nothing else.
#   npm run test:database
set -euo pipefail
cd "$(dirname "$0")/.."
bin=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)
[ -n "$bin" ] || bin=$(dirname "$(command -v initdb)")
dir=$(mktemp -d)
# Postgres won't run as root, which is what most containers are.
as=(); if [ "$(id -u)" = 0 ]; then chown postgres "$dir"; as=(runuser -u postgres --); fi
stop() { "${as[@]}" "$bin/pg_ctl" -D "$dir/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$dir"; }
trap stop EXIT
"${as[@]}" "$bin/initdb" -D "$dir/data" -U postgres --auth=trust >/dev/null
"${as[@]}" "$bin/pg_ctl" -D "$dir/data" -o "-k $dir -c listen_addresses=''" -l "$dir/log" -w start >/dev/null
run() { "$bin/psql" -h "$dir" -U postgres -v ON_ERROR_STOP=1 -q -o /dev/null -f "$1"; }
run supabase/tests/stand-in.sql
for f in supabase/migrations/*.sql; do run "$f"; done
for f in supabase/tests/*.sql; do [ "$f" = supabase/tests/stand-in.sql ] || { run "$f"; echo "PASS  $f"; }; done

# Two free saves at the same moment: only one may get in.
psql=("$bin/psql" -h "$dir" -U postgres -qAt)
"${psql[@]}" -c "insert into auth.users values ('00000000-0000-4000-8000-00000000000c', 'c@example.com')"
for i in 1 2 3 4; do
  "${psql[@]}" -c "begin; set local role authenticated; select set_config('request.jwt.claims', '{\"sub\":\"00000000-0000-4000-8000-00000000000c\"}', true); insert into public.sites (state) values ('$i'); select pg_sleep(0.3); commit;" >/dev/null 2>&1 &
done
wait
got=$("${psql[@]}" -c "select count(*) from public.sites")
[ "$got" = 1 ] || { echo "FAIL  four free saves at once: $got got in"; exit 1; }
echo "PASS  four free saves at once: one gets in"
