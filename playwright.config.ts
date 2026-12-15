import { defineConfig } from "@playwright/test";

// Окремі база й порт: сценарії не чіпають дані розробки й не підхоплюють чужий сервер.
const PORT = 3300;
export const E2E_DATABASE_URL = process.env.E2E_DATABASE_URL ?? "postgresql://khalabuda:khalabuda@localhost:55433/khalabuda_e2e";

export const config = defineConfig({
  testDir: "tests/e2e",
  globalSetup: "tests/setup/e2e.ts",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  // Ширина як у макетах.
  use: { baseURL: `http://localhost:${PORT}`, viewport: { width: 402, height: 874 } },
  webServer: {
    command: `npx next dev --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: { DATABASE_URL: E2E_DATABASE_URL, BOT_TOKEN: "", BOT_USERNAME: "", APP_URL: `http://localhost:${PORT}` },
  },
});

export default config;
