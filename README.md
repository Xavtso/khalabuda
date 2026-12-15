# Халабуда

Telegram mini app для пари чи сімʼї. План і правила: `docs/PLAN.md`.

## Локально

Потрібні Node 24 і Docker.

```sh
cp .env.example .env
docker compose -f docker-compose.dev.yml up -d   # Postgres на localhost:55433
npm install
npm run db:migrate
npm run dev                                      # http://localhost:3000
```

Без `BOT_TOKEN` застосунок у браузері входить як тестовий «Віталій» через `/api/v1/dev/init-data`. Цей маршрут існує лише в `next dev`.

| Команда | Що робить |
|---|---|
| `npm run dev` | застосунок |
| `npm run worker` | бот (потрібні `BOT_TOKEN` і `APP_URL` з https) |
| `npm test` | доменні тести на справжньому Postgres, сам піднімає `docker-compose.dev.yml` |
| `npm run e2e` | наскрізні сценарії Playwright |
| `npm run check` | типи й лінт |

`/ui` показує всі компоненти у світлій і темній темах. На production його немає.

## Сервер

Один VPS, на ньому production і staging поруч: `docker-compose.yml` (Caddy, Postgres, по app і worker на кожне середовище).

### Один раз

1. Два записи DNS (A) на IP сервера: для production і для staging.
2. Docker з плагіном compose. Користувач `deploy` у групі `docker`, тека `/srv/khalabuda` належить йому, у ній тека `deploy/`.
3. `docker login ghcr.io` від імені `deploy`: GitHub token з правом `read:packages`, бо образ приватний.
4. У `/srv/khalabuda` поклади `.env` з `deploy/server.env.example`. Ще поклади `production.env` і `staging.env` з `deploy/app.env.example`, у кожного середовища свій бот.
   `ADMIN_CHAT_ID` — це id Віталія в Telegram. Його можна взяти, наприклад, у @userinfobot. Спершу натисни `/start` у кожному боті, інакше бот не зможе писати.
5. У GitHub → Settings → Secrets and variables → Actions додай:
   - `SSH_TARGET`: `deploy@<ip>`;
   - `SSH_KEY`: приватний ключ, чий публічний лежить у `~deploy/.ssh/authorized_keys`;
   - `SSH_KNOWN_HOSTS`: результат `ssh-keyscan <ip>`.
6. Злий будь-що в `main`: CI збере образ і підніме staging. Потім Actions → Production → Run workflow.
7. Нічна копія:
   - `rclone config`, щоб зʼявився remote з `BACKUP_REMOTE`;
   - у `crontab -e` користувача `deploy` додай рядок з `deploy/backup.sh`;
   - відразу перевір відновлення за `docs/restore.md`.

### Щодня

- Кожне злиття в `main`: перевірки, образ `:staging`, деплой на staging.
- Production лише вручну: Actions → Production. Туди йде той самий образ, що вже стоїть на staging.
- Помилки сервера, worker і нічної копії приходять ботом у чат `ADMIN_CHAT_ID`.
