#!/usr/bin/env bash
# Never replace a live database. Create a new database for verification or recovery.
set -euo pipefail
file=${1:?Specify a backup file}
test -s "$file"
name="clinic_restore_$(date +%Y%m%d_%H%M%S)"
run() { docker compose exec -T db "$@"; }
run createdb -U clinic "$name"
run pg_restore --exit-on-error --single-transaction --no-owner -U clinic -d "$name" < "$file"
run psql -U clinic -d "$name" -v ON_ERROR_STOP=1 -c 'SELECT count(*) AS patients FROM clinic.patients'
echo "Restored database: $name"
