import { inject } from "vitest";

// Обробники маршрутів беруть базу з src/server/db, а той читає адресу під час імпорту:
// виставляємо її до того, як тест щось імпортує.
process.env.DATABASE_URL = inject("databaseUrl");
