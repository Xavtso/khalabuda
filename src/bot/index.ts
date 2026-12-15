import { Bot, InlineKeyboard } from "grammy";
import { botMember } from "@/domain/members";
import { unblockBot } from "@/domain/users";
import type { Db } from "@/server/db";
import { RECEIPT_PDF_MAX_BYTES, readReceiptPdf } from "@/server/receipt-pdf";
import { reportError } from "@/server/report";

// Перший рядок із макета запрошення: бот у Telegram має сказати, що це, ще до кнопки.
const GREETING = "Спільні справи, покупки й кухня.";

export function createBot(token: string, appUrl: string, db: Db): Bot {
  const bot = new Bot(token);
  const open = (label: string, path = "/") => new InlineKeyboard().webApp(label, new URL(path, appUrl).toString());

  bot.command("start", async (ctx) => {
    if (ctx.from) await unblockBot(db, String(ctx.from.id));
    await ctx.reply(GREETING, { reply_markup: open("Відкрити халабуду") });
  });

  // «Поділитися» чеком із застосунку магазину в цей чат (AddReceipt).
  bot.on("message:document", async (ctx) => {
    const document = ctx.message.document;
    if (document.mime_type !== "application/pdf") return;
    const member = await botMember(db, String(ctx.from.id));
    if (!member) {
      await ctx.reply("Спершу зайди в халабуду.", { reply_markup: open("Відкрити халабуду") });
      return;
    }
    const unreadable = "Не вийшло прочитати цей чек. Поки що розуміємо PDF-чеки АТБ.";
    if ((document.file_size ?? 0) > RECEIPT_PDF_MAX_BYTES) {
      await ctx.reply(unreadable);
      return;
    }
    // Файл беремо в памʼять і забуваємо після читання: на диск він не потрапляє.
    const file = await ctx.getFile();
    const response = await fetch(`https://api.telegram.org/file/bot${token}/${file.file_path}`);
    if (!response.ok) throw new Error(`Telegram не віддав файл: ${response.status}`);
    const result = await readReceiptPdf(db, new Date(), member, new Uint8Array(await response.arrayBuffer()));
    if (result.state === "review") {
      await ctx.reply("Чек прочитано. Перевір, що покласти вдома.", { reply_markup: open("Перевірити", `/receipts/${result.receiptId}`) });
    } else if (result.state === "already") {
      await ctx.reply("Цей чек уже додано.");
    } else {
      await ctx.reply(unreadable);
    }
  });

  // Без catch grammY зупиняє long polling на першій помилці обробника.
  bot.catch((err) => reportError("bot", err.error));

  return bot;
}
