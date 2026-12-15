import { Bot, InlineKeyboard } from "grammy";
import { reportError } from "@/server/report";

// Перший рядок із макета запрошення: бот у Telegram має сказати, що це, ще до кнопки.
const GREETING = "Спільні справи, покупки й кухня.";

export function createBot(token: string, appUrl: string): Bot {
  const bot = new Bot(token);

  bot.command("start", (ctx) =>
    ctx.reply(GREETING, {
      reply_markup: new InlineKeyboard().webApp("Відкрити халабуду", appUrl),
    }),
  );

  // Без catch grammY зупиняє long polling на першій помилці обробника.
  bot.catch((err) => reportError("bot", err.error));

  return bot;
}
