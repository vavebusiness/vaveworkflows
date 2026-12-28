#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
export tmpdir=$(mktemp -d /tmp/vave-qa-XXXXXXXX)
export PGDATA="$tmpdir/cluster" PGUSER=postgres PGDATABASE=postgres PGHOST=127.0.0.1 PGPORT=$(node -e "const s=require('net').createServer().listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})")
export PGPASSWORD=$(node -p "require('node:crypto').randomBytes(32).toString('hex')")
printf '%s\n' "$PGPASSWORD" >"$tmpdir/db-pass" 
pg="$PWD/node_modules/@embedded-postgres/linux-x64/native/bin"
node "$pg/../../scripts/hydrate-symlinks.js"
cleanup(){
  if test -f "$PGDATA/postmaster.pid"; then "$pg/pg_ctl" -D "$PGDATA" -m fast -w stop >/dev/null || return 1; fi
  rm -rf -- "$tmpdir"
}
trap cleanup EXIT
"$pg/initdb" -D "$PGDATA" --no-locale -E UTF8 --auth-host=scram-sha-256 --auth-local=reject --pwfile="$tmpdir/db-pass" -U postgres >"$tmpdir/init.log"
"$pg/pg_ctl" -D "$PGDATA" -l "$tmpdir/db.log" -o "-c listen_addresses=127.0.0.1 -c unix_socket_directories='' -p $PGPORT" -w start >/dev/null || { tail -8 "$tmpdir/db.log"; exit 1; }
"$pg/postgres" --version
export FONTCONFIG_PATH=/etc/fonts FONTCONFIG_FILE=/etc/fonts/fonts.conf
node release-test.cjs
