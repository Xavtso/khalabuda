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
  },
});
