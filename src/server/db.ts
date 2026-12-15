import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

export type Db = PrismaClient;

export function createDb(connectionString: string): Db {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

// next dev перезавантажує модулі; без цього кожна зміна відкривала б новий пул зʼєднань.
const cached = globalThis as unknown as { khalabudaDb?: Db };

export const db: Db = cached.khalabudaDb ?? createDb(process.env.DATABASE_URL ?? "");
if (process.env.NODE_ENV !== "production") cached.khalabudaDb = db;
