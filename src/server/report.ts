import { adminChatId, appEnv } from "./env";

// Однакова помилка не частіше, ніж раз на 10 хвилин, щоб зациклений збій не засипав чат.
const REPEAT_MS = 10 * 60 * 1000;
const lastSent = new Map<string, number>();

/**
 * Шле помилку сервера чи worker боту в чат адміністратора.
 * Лише назву, повідомлення й рядки стеку: тіла запитів і тексти людей сюди не потрапляють.
 */
export async function reportError(where: string, error: unknown): Promise<void> {
  console.error(`[${where}]`, error);
  const chatId = adminChatId();
  const token = process.env.BOT_TOKEN;
  if (!chatId || !token) return;

  const err = error instanceof Error ? error : new Error(String(error));
  const key = `${where}:${err.name}:${err.message}`;
  const at = Date.now();
  if (at - (lastSent.get(key) ?? 0) < REPEAT_MS) return;
  lastSent.set(key, at);

  // Лише рядки «at ...»: багаторядкове повідомлення теж сидить у stack.
  const frames = (err.stack ?? "").split("\n").map((line) => line.trim()).filter((line) => line.startsWith("at ")).slice(0, 5);
  const text = [`${appEnv()} · ${where}`, `${err.name}: ${safeMessage(err)}`, ...frames].join("\n");
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, disable_notification: false }),
      signal: AbortSignal.timeout(5000),
    });
  } catch (sendError) {
    console.error("[report] не вдалося надіслати помилку", sendError);
  }
}

// Prisma кладе в повідомлення весь запит разом зі значеннями, тобто з текстами людей. Від неї беремо лише код.
function safeMessage(err: Error): string {
  if (err.name.startsWith("PrismaClient")) {
    const code = (err as { code?: unknown }).code;
    return typeof code === "string" ? code : "без коду";
  }
  return err.message.slice(0, 300);
}
