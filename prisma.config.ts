import { defineConfig } from "prisma/config";

// Prisma 7 сам .env не читає. На сервері змінні приходять із compose, файлу там немає.
try {
  process.loadEnvFile();
} catch {}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // generate бази не потребує, тож чистий `npm install` працює й без .env.
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
