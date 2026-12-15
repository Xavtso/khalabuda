// Змінні оточення в одному місці. APP_ENV відрізняє staging від production: NODE_ENV там однаковий.

export type AppEnv = "development" | "staging" | "production";

export function appEnv(): AppEnv {
  const value = process.env.APP_ENV;
  if (value === "staging" || value === "production") return value;
  return process.env.NODE_ENV === "production" ? "production" : "development";
}

// Щоб увійти локально без бота з BotFather. Поза розробкою порожній токен = вхід закритий.
const DEV_BOT_TOKEN = "dev-bot-token";

export function botToken(): string {
  const token = process.env.BOT_TOKEN ?? "";
  if (!token && process.env.NODE_ENV === "development") return DEV_BOT_TOKEN;
  return token;
}

export function appUrl(): string {
  return process.env.APP_URL ?? "";
}

export function adminChatId(): string {
  return process.env.ADMIN_CHAT_ID ?? "";
}

/** Імʼя бота для посилань t.me/<бот>?startapp=. Порожнє лише в розробці без бота. */
export function botUsername(): string {
  // BotFather показує імʼя з @, і його так і копіюють; у t.me/<бот> @ ламає посилання.
  return (process.env.BOT_USERNAME ?? "").replace(/^@/, "");
}

export function filesDir(): string {
  return process.env.FILES_DIR || "./data/files";
}

// Ключ для адрес календарів і токенів Google (AES-256-GCM): 32 байти в base64.
// У розробці без ключа беремо сталий, щоб не заважав; поза розробкою порожній ключ — помилка, а не тиха заглушка.
const DEV_SECRETS_KEY = Buffer.alloc(32, 7).toString("base64");

export function secretsKey(): Buffer {
  const raw = process.env.SECRETS_KEY ?? (process.env.NODE_ENV === "production" ? "" : DEV_SECRETS_KEY);
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("SECRETS_KEY має бути 32 байти в base64");
  return key;
}
