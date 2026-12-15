import { inject } from "vitest";
import { createDb } from "@/server/db";

export const testDb = createDb(inject("databaseUrl"));

/** Чистить усі таблиці між тестами. */
export async function resetDb(): Promise<void> {
  const tables = await testDb.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length === 0) return;
  const list = tables.map((t) => `"${t.tablename}"`).join(", ");
  await testDb.$executeRawUnsafe(`TRUNCATE ${list} CASCADE`);
}
