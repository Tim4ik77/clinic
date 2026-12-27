#!/usr/bin/env bash
# Run only against an isolated, freshly seeded database.
set -euo pipefail
cd "$(dirname "$0")/.."
db="clinic_test_$$"
container="clinic-test-$$"
run() { docker compose exec -T db "$@"; }
sql() { run psql -v ON_ERROR_STOP=1 -X -qAt -U clinic -d "$db" "$@"; }
run createdb -U clinic "$db"
cleanup() {
  if [[ -n ${cid:-} ]]; then docker rm -f "$cid" >/dev/null; fi
  if [[ -n ${testdir:-} ]]; then run rm -r "$testdir"; fi
  run dropdb -U clinic "$db"
}
trap cleanup EXIT
testdir=$(run mktemp -d /tmp/clinic-check.XXXXXXXX)
tar -C db -cf - . | run tar -C "$testdir" -xf -
for part in stage2/sql/install stage2/sql/05_seed stage2/sql/05_seed stage2/tests/integrity stage2/tests/lifecycle stage2/tests/queue stage3/install upgrades/01_clinic upgrades/02_patient_email upgrades/03_visits upgrades/04_episode_appointments upgrades/05_important_notifications; do
  sql -f "$testdir/$part.sql" >/dev/null
  echo "$part passed"
done
sql -v size="${SIZE:-5000}" <<'SQL'
SET search_path=clinic,public;
WITH inserted AS (
 INSERT INTO users(email,password_hash,role)
 SELECT 'load'||g||'@example.com',(SELECT password_hash FROM users WHERE email='patient1@example.com'),'patient'
 FROM generate_series(1, :size) g RETURNING id,email
)
INSERT INTO patients(user_id,full_name,birth_date,oms_number)
 SELECT id,email,date '1990-01-01','8'||lpad(id::text,15,'0') FROM inserted;
ANALYZE;
SELECT count(*) || ' patients' FROM patients;
SQL
DEMO_PASSWORD="$(openssl rand -hex 16)"
export DEMO_PASSWORD
cid=$(docker compose run --name "$container" --no-deps -d -p 127.0.0.1::18131 \
  -e DEMO_PASSWORD -e "POSTGRES_URL=jdbc:postgresql://db:5432/$db" app)
export BASE_URL="http://$(docker port "$cid" 18131/tcp)"
curl --retry 25 --retry-all-errors --retry-delay 1 -fsS "$BASE_URL/" >/dev/null
python3 "$PWD"/scripts/smoke.py
python3 -B "$PWD"/scripts/acceptance.py
python3 "$PWD"/scripts/security_checks.py
