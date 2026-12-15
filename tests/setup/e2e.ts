import { E2E_DATABASE_URL } from "../../playwright.config";
import { preparedDatabase, truncateAll } from "./postgres";

/** Наскрізні сценарії починаються з порожньої окремої бази, щоб не залежати від даних розробки. */
export default async function setup() {
  await truncateAll(await preparedDatabase(E2E_DATABASE_URL, "khalabuda_e2e"));
}
