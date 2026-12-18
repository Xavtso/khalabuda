import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    include: ["tests/domain/**/*.test.ts"],
    globalSetup: ["tests/setup/database.ts"],
    setupFiles: ["tests/setup/env.ts"],
    // Одна база на всі файли: паралельні файли чистили б таблиці одне одному.
    fileParallelism: false,
    testTimeout: 20_000,
    // Сервер у Docker живе в UTC, а розробка — у Києві. Ганяємо як на сервері, щоб місцевий час не підігравав коду.
    env: { TZ: "UTC" },
  },
});
