import { execFileSync } from "node:child_process";
import pg from "pg";

const LOCAL = "postgresql://khalabuda:khalabuda@localhost:55433";

/**
 * Адреса окремої бази з накоченими міграціями. Без готової адреси піднімає Postgres із docker-compose.dev.yml
 * (у CI його дає сервіс).
 */
export async function preparedDatabase(given: string | undefined, name: string): Promise<string> {
  let url = given;
  if (!url) {
    execFileSync("docker", ["compose", "-f", "docker-compose.dev.yml", "up", "-d", "--wait"], { stdio: "inherit" });
    url = `${LOCAL}/${name}`;
  }
  await ensureDatabase(url);
  execFileSync("npx", ["prisma", "migrate", "deploy"], { stdio: "inherit", env: { ...process.env, DATABASE_URL: url } });
  return url;
}

async function ensureDatabase(url: string) {
  const target = new URL(url);
  const name = target.pathname.slice(1);
  const admin = new URL(url);
  admin.pathname = "/postgres";
  const client = new pg.Client({ connectionString: admin.toString() });
  await client.connect();
  try {
    const found = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
    if (found.rowCount === 0) await client.query(`CREATE DATABASE "${name.replaceAll('"', "")}"`);
  } finally {
    await client.end();
  }
}

/** Порожні таблиці, міграції лишаються. */
export async function truncateAll(url: string): Promise<void> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const { rows } = await client.query<{ tablename: string }>(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'",
    );
    if (rows.length > 0) await client.query(`TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(", ")} CASCADE`);
  } finally {
    await client.end();
  }
}
