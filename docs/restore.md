# Відновлення з нічної копії

Копію робить `deploy/backup.sh` щоночі о 03:30 UTC. У `$BACKUP_REMOTE/<дата>/` лежать два файли:

- `db.dump` — база production (`pg_dump -Fc`);
- `files.tar.gz` — фото з `/data/files`.

Тримаємо 30 днів. Staging не копіюємо.

Усі команди нижче виконуються на сервері в `/srv/khalabuda`.

## 0. Якщо сервер новий

Підніми його за розділом «Сервер» у `README.md` до команди `docker compose up -d` включно. Міграції створять порожню базу, далі її замінить копія.

## 1. Вибери копію

```sh
set -a; . ./.env; set +a
rclone lsf "$BACKUP_REMOTE"            # дати, найсвіжіша внизу
rclone copy "$BACKUP_REMOTE/2026-12-15" /tmp/restore
ls -la /tmp/restore                    # db.dump і files.tar.gz, не нульового розміру
```

## 2. Зупини production

```sh
docker compose stop app worker
```

Staging, Caddy і Postgres працюють далі.

## 3. Віднови базу

```sh
docker compose exec -T postgres pg_restore -U khalabuda -d khalabuda \
  --clean --if-exists --no-owner --single-transaction < /tmp/restore/db.dump
```

`--single-transaction`: якщо щось піде не так, база лишиться такою, як була до команди.

## 4. Віднови фото

```sh
docker compose run --rm --no-deps -T --entrypoint sh app \
  -c 'find /data/files -mindepth 1 -delete && tar -C /data/files -xzf -' < /tmp/restore/files.tar.gz
```

## 5. Запусти й перевір

```sh
docker compose up -d app worker
docker compose exec -T postgres psql -U khalabuda -d khalabuda -c 'select count(*) from "User"'
docker compose run --rm --no-deps -T --entrypoint ls app -R /data/files | head
rm -rf /tmp/restore
```

Відкрий бота на телефоні: «Дім» показує свою халабуду, людей і справи на дату копії.

## Журнал перевірок

| Дата | Де | Що відновлено |
|---|---|---|
| 15.12.2026 | Локальна копія сервера (той самий `docker-compose.yml`, томи знищено через `docker compose down -v`) | База: 2 людини й таблиця міграцій. Фото: `photos/a.webp` |

Після першого розгортання на VPS повтори кроки 1–5 там і допиши рядок.
