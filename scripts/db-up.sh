#!/bin/sh
set -eu

docker compose "$@" up -d --wait --wait-timeout 60 postgres
docker compose "$@" exec -T postgres psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres < "$(dirname "$0")/provision.sql"
