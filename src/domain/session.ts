import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import type { Db } from "@/server/db";
import { unauthorized } from "./errors";
import { addDays, DAY_MS } from "./time";

export const SESSION_DAYS = 30;

export interface TelegramUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
}

/**
 * Перевіряє initData з Telegram: підпис ключем HMAC_SHA256(bot_token, "WebAppData")
 * і що auth_date не старший за добу. Повертає людину або null.
 */
export function verifyInitData(raw: string, botToken: string, now: Date): TelegramUser | null {
  if (!botToken) return null;
  const params = new URLSearchParams(raw);
  const hash = params.get("hash");
  if (!hash) return null;

  const pairs = [...params].filter(([key]) => key !== "hash");
  pairs.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const checkString = pairs.map(([key, value]) => `${key}=${value}`).join("\n");

  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  const expected = createHmac("sha256", secret).update(checkString).digest();
  const given = Buffer.from(hash, "hex");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;

  const authDate = Number(params.get("auth_date"));
  if (!Number.isFinite(authDate) || now.getTime() - authDate * 1000 > DAY_MS) return null;

  try {
    const user = JSON.parse(params.get("user") ?? "") as TelegramUser;
    return Number.isSafeInteger(user.id) && typeof user.first_name === "string" ? user : null;
  } catch {
    return null;
  }
}

/** Підписує initData так само, як Telegram. Потрібне тестам і входу під час розробки. */
export function signInitData(fields: Record<string, string>, botToken: string): string {
  const pairs = Object.entries(fields).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  const hash = createHmac("sha256", secret)
    .update(pairs.map(([key, value]) => `${key}=${value}`).join("\n"))
    .digest("hex");
  return new URLSearchParams([...pairs, ["hash", hash]]).toString();
}

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export interface StartedSession {
  token: string;
  expiresAt: Date;
  userId: string;
}

/** Вхід через initData: знаходить або створює людину й видає токен на 30 днів. У базі лише хеш. */
export async function startSession(
  db: Db,
  now: Date,
  input: { initData: string; botToken: string },
): Promise<StartedSession> {
  const tg = verifyInitData(input.initData, input.botToken, now);
  if (!tg) throw unauthorized();

  const userId = await findOrCreateUser(db, tg);
  const token = randomBytes(32).toString("base64url");
  const expiresAt = addDays(now, SESSION_DAYS);
  await db.session.create({ data: { userId, tokenHash: hashToken(token), expiresAt, createdAt: now } });
  return { token, expiresAt, userId };
}

async function findOrCreateUser(db: Db, tg: TelegramUser): Promise<string> {
  const where = { provider_providerUserId: { provider: "TELEGRAM" as const, providerUserId: String(tg.id) } };
  const found = await db.authIdentity.findUnique({ where, select: { userId: true } });
  if (found) return found.userId;
  try {
    const created = await db.authIdentity.create({
      data: { provider: "TELEGRAM", providerUserId: String(tg.id), user: { create: { displayName: tg.first_name } } },
      select: { userId: true },
    });
    return created.userId;
  } catch (error) {
    // Перший вхід з двох вкладок одночасно: другий запит бере вже створену людину.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const again = await db.authIdentity.findUniqueOrThrow({ where, select: { userId: true } });
      return again.userId;
    }
    throw error;
  }
}

/** Знаходить людину за токеном. Немає або прострочена сесія: 401. */
export async function authenticate(db: Db, now: Date, token: string) {
  if (!token) throw unauthorized();
  const session = await db.session.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: true } });
  if (!session || session.expiresAt <= now) throw unauthorized();
  return session.user;
}
