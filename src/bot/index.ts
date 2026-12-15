import { Bot, InlineKeyboard } from "grammy";
import { unblockBot } from "@/domain/users";
import type { Db } from "@/server/db";
import { reportError } from "@/server/report";

// Перший рядок із макета запрошення: бот у Telegram має сказати, що це, ще до кнопки.
const GREETING = "Спільні справи, покупки й кухня.";

export function createBot(token: string, appUrl: string, db: Db): Bot {
  const bot = new Bot(token);

  bot.command("start", async (ctx) => {
    if (ctx.from) await unblockBot(db, String(ctx.from.id));
    await ctx.reply(GREETING, {
      reply_markup: new InlineKeyboard().webApp("Відкрити халабуду", appUrl),
    });
  });

  // Без catch grammY зупиняє long polling на першій помилці обробника.
  bot.catch((err) => reportError("bot", err.error));

  return bot;
}
