import { createHmac, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { addDays, ceilToHour } from "@/domain/time";
import { botToken, filesDir } from "./env";

// Фото лежать пласко: <uuid>.webp. Інше імʼя не пускаємо, щоб ../ не вивів за теку.
const NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/;

// Окремий ключ від токена бота: новий секрет у .env не потрібен, а змінений токен відкличе всі посилання.
const key = () => createHmac("sha256", "khalabuda-files").update(botToken()).digest();
const sign = (name: string, expires: number) => createHmac("sha256", key()).update(`${name}:${expires}`).digest("base64url");

/**
 * Посилання на фото на 24 години: тег img не вміє слати Bearer.
 * Кінець округлено до години, щоб опитування раз на 10 с не міняло адресу і картинка не вантажилась наново.
 */
export function signedFileUrl(name: string, now: Date): string {
  const expires = Math.floor(ceilToHour(addDays(now, 1)).getTime() / 1000);
  return `/files/${name}?e=${expires}&s=${sign(name, expires)}`;
}

/** Скільки секунд посилання ще живе, або null, якщо воно підроблене чи прострочене. */
export function checkFileUrl(name: string, expiresParam: string, signature: string, now: Date): number | null {
  const expires = Number(expiresParam);
  if (!NAME.test(name) || !Number.isSafeInteger(expires)) return null;
  const expected = Buffer.from(sign(name, expires));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const left = expires - Math.floor(now.getTime() / 1000);
  return left > 0 ? left : null;
}

export function readStoredFile(name: string): Promise<Buffer> {
  return readFile(path.join(filesDir(), name));
}
