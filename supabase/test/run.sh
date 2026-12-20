#!/usr/bin/env bash
# Applies the migrations to a throwaway local PostgreSQL cluster and runs the RLS tests.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
bin="$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)"
data="$(mktemp -d)"
port=54329
cleanup() { "$bin/pg_ctl" -D "$data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$data"; }
trap cleanup EXIT
runas=()
if [ "$(id -u)" = 0 ]; then chown -R postgres "$data"; runas=(runuser -u postgres --); fi
"${runas[@]}" "$bin/initdb" -D "$data" -U postgres -A trust >/dev/null
"${runas[@]}" "$bin/pg_ctl" -D "$data" -o "-p $port -k /tmp" -l "$data/log" start -w >/dev/null
psql() { "${runas[@]}" "$bin/psql" -h /tmp -p "$port" -U postgres -d postgres -v ON_ERROR_STOP=1 -q "$@"; }
psql -f "$here/stub_auth.sql"
for migration in "$here"/../migrations/*.sql; do psql -f "$migration"; done
psql -f "$here/rls_test.sql"
