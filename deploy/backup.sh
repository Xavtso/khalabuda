#!/usr/bin/env bash
# Нічна копія production: база й фото, поза сервер через rclone. Cron на хості:
#   30 3 * * * /srv/khalabuda/deploy/backup.sh >> /var/log/khalabuda-backup.log 2>&1
# Як відновити: docs/restore.md.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env; . ./production.env; set +a

: "${BACKUP_REMOTE:?BACKUP_REMOTE порожній}"
KEEP_DAYS=30
stamp=$(date -u +%Y-%m-%d)
tmp=$(mktemp -d)

# Копія, про яку ніхто не знає, що вона не вдалась, гірша за відсутню: кажемо в чат адміністратора.
finish() {
  local status=$?
  rm -rf "$tmp"
  if [ "$status" -ne 0 ] && [ -n "${BOT_TOKEN:-}" ] && [ -n "${ADMIN_CHAT_ID:-}" ]; then
    curl -fsS -o /dev/null --data-urlencode "chat_id=$ADMIN_CHAT_ID" \
      --data-urlencode "text=production · нічна копія не вдалась ($stamp), див. /var/log/khalabuda-backup.log" \
      "https://api.telegram.org/bot$BOT_TOKEN/sendMessage" || true
  fi
}
trap finish EXIT

docker compose exec -T postgres pg_dump -U khalabuda -Fc khalabuda > "$tmp/db.dump"
# Битий дамп мовчки пролежав би 30 днів: читаємо його зміст одразу.
docker compose exec -T postgres pg_restore --list < "$tmp/db.dump" > /dev/null

docker compose run --rm --no-deps -T --entrypoint tar app -C /data/files -czf - . > "$tmp/files.tar.gz"

rclone copy "$tmp" "$BACKUP_REMOTE/$stamp"
rclone delete --min-age "${KEEP_DAYS}d" "$BACKUP_REMOTE"
rclone rmdirs --leave-root "$BACKUP_REMOTE"
echo "$(date -u +%FT%TZ) копія $stamp: база $(wc -c < "$tmp/db.dump") Б, фото $(wc -c < "$tmp/files.tar.gz") Б"
