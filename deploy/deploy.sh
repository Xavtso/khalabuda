#!/usr/bin/env bash
# Запускає GitHub Actions на сервері після копіювання файлів: ./deploy/deploy.sh staging|production
set -euo pipefail
cd "$(dirname "$0")/.."

case "${1:-}" in
  staging) services=(migrate-staging app-staging worker-staging) ;;
  production) services=(migrate app worker) ;;
  *) echo "Вкажи staging або production" >&2; exit 2 ;;
esac

docker compose pull "${services[@]}"
# migrate іде першим: якщо міграція впаде, app і worker лишаться на старій версії, а крок у CI почервоніє.
docker compose up -d "${services[@]}"
docker compose up -d caddy
docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile
# Старі образи по 1,5 ГБ швидко забили б диск VPS.
docker image prune -f > /dev/null
