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
