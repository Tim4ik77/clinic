#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ ! -e .env ]]; then
  db_password=$(openssl rand -hex 24)
  jwt_secret=$(openssl rand -hex 48)
  demo_password=$(openssl rand -hex 12)
  (
    umask 077
    set -o noclobber
    printf 'CLINIC_DB_PASSWORD=%s\nCLINIC_JWT_SECRET=%s\nDEMO_PASSWORD=%s\n' \
      "$db_password" "$jwt_secret" "$demo_password" > .env
  )
fi

docker compose up -d --build app
