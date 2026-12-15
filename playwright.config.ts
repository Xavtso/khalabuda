import { defineConfig } from "@playwright/test";

// Наскрізні E1–E3 зʼявляться разом зі своїми етапами. Ширина як у макетах.
export const config = defineConfig({
  testDir: "tests/e2e",
  use: { baseURL: "http://localhost:3100", viewport: { width: 402, height: 874 } },
  webServer: { command: "npx next dev --port 3100", url: "http://localhost:3100", reuseExistingServer: true },
});

export default config;
