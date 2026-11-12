#!/usr/bin/env bash
# Replaces the database and the uploaded manuals with the content of an archive made by backup.sh.
#   sudo /opt/manuals/restore.sh <archive>
# The API and the web app are stopped meanwhile, so nothing writes while the data is replaced.
set -euo pipefail

cd "$(dirname "$0")"

archive=${1:?usage: restore.sh <archive>}
archive=$(realpath "$archive")
UPLOADS_DIR=${UPLOADS_DIRECTORY:-/opt/manuals/data/uploads}
# The API runs as the user "node" of the Node.js image: uid and gid 1000.
APP_UID=1000
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

tar -xzf "$archive" -C "$work"
dumps=("$work"/db-*.dump)
[[ ${#dumps[@]} -eq 1 && -f ${dumps[0]} ]] || { echo "$archive must hold exactly one db-<time>.dump" >&2; exit 1; }

docker compose stop web api
docker compose up -d --wait postgres
docker compose exec -T postgres psql -U rag -d postgres -v ON_ERROR_STOP=1 \
  -c 'DROP DATABASE IF EXISTS rag WITH (FORCE)' -c 'CREATE DATABASE rag OWNER rag'
docker compose exec -T postgres pg_restore -U rag -d rag --no-owner --exit-on-error <"${dumps[0]}"

uploads=$work/$(basename "$UPLOADS_DIR")
mkdir -p "$UPLOADS_DIR"
find "$UPLOADS_DIR" -mindepth 1 -delete
if [[ -d $uploads ]]; then
  cp -a "$uploads/." "$UPLOADS_DIR/"
fi
chown -R "$APP_UID:$APP_UID" "$UPLOADS_DIR"

docker compose up -d --wait
echo "Restored from $archive"
