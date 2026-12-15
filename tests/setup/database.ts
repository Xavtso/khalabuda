import type { TestProject } from "vitest/node";
import { preparedDatabase } from "./postgres";

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

/** Тестова база для домену: створює її й накочує міграції. */
export default async function setup(project: TestProject) {
  project.provide("databaseUrl", await preparedDatabase(process.env.TEST_DATABASE_URL, "khalabuda_test"));
}
