#!/usr/bin/env bash
# Backs up the database and the uploaded manuals into one archive; the app keeps running.
#   sudo /opt/manuals/backup.sh [archive]      default: /opt/manuals/backups/manuals-<UTC time>.tar.gz
# Move to another server: copy the archive there and run restore.sh with it.
set -euo pipefail

cd "$(dirname "$0")"

UPLOADS_DIR=${UPLOADS_DIRECTORY:-/opt/manuals/data/uploads}
stamp=$(date -u +%Y%m%dT%H%M%SZ)
archive=${1:-backups/manuals-$stamp.tar.gz}
dump=db-$stamp.dump
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

docker compose exec -T postgres pg_dump -U rag -d rag --format=custom >"$work/$dump"
mkdir -p "$(dirname "$archive")"
tar -czf "$archive" -C "$work" "$dump" -C "$(dirname "$UPLOADS_DIR")" "$(basename "$UPLOADS_DIR")"

echo "Backup: $archive ($(du -h "$archive" | cut -f1))"
