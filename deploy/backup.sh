#!/usr/bin/env bash
# Roz ka backup: database (mongodump) + uploads folder. Pichhle 7 din rakhta hai.
# Cron (tuggotaxi user):  30 2 * * * bash /var/www/tuggo-taxi/deploy/backup.sh >> /var/tuggo-taxi/backups/backup.log 2>&1
# Backups isi server par hain; disk kharab hone se bachne ke liye inhe bahar (S3/dusra server) bhi copy karein.
set -euo pipefail

ENV_FILE=/var/www/tuggo-taxi/backend/.env
UPLOADS=/var/tuggo-taxi/uploads
DEST=/var/tuggo-taxi/backups
KEEP_DAYS=7

MONGO_URI=$(grep -E '^MONGO_URI=' "$ENV_FILE" | head -1 | cut -d= -f2-)
[ -n "$MONGO_URI" ] || { echo "MONGO_URI $ENV_FILE me nahi mila" >&2; exit 1; }

STAMP=$(date +%Y-%m-%d_%H%M)
mkdir -p "$DEST"
umask 077 # backups me KYC aur bank data hai: sirf owner padh sake

echo "[$STAMP] database"
mongodump --uri="$MONGO_URI" --gzip --archive="$DEST/db-$STAMP.archive.gz" --quiet

echo "[$STAMP] uploads"
tar -czf "$DEST/uploads-$STAMP.tar.gz" -C "$(dirname "$UPLOADS")" "$(basename "$UPLOADS")"

find "$DEST" -name 'db-*.archive.gz' -mtime +"$KEEP_DAYS" -delete
find "$DEST" -name 'uploads-*.tar.gz' -mtime +"$KEEP_DAYS" -delete
echo "[$STAMP] backup ho gaya"
