import { Bot, InlineKeyboard } from "grammy";
import type { BotConfig, Context } from "grammy";
import { chatAction, chatOwner, takeMessage, type ChatAction, type ChatReply } from "@/domain/chat";
import { botMember } from "@/domain/members";
import { unblockBot } from "@/domain/users";
import type { Db } from "@/server/db";
import { RECEIPT_PDF_MAX_BYTES, readReceiptPdf } from "@/server/receipt-pdf";
import { reportError } from "@/server/report";

// Перший рядок із макета запрошення: бот у Telegram має сказати, що це, ще до кнопки.
const GREETING = "Спільні справи, покупки й кухня.";
const STRANGER = "Вибач, я допомагаю лише тим, хто живе в халабуді. Попроси запрошення в когось із домашніх.";
const ACTIONS: ChatAction[] = ["undo", "redo", "add", "drop", "shopping", "task", "event"];

export interface BotOptions {
  /** Тести підставляють відомого бота, щоб grammY не питав Telegram про себе. */
  botInfo?: BotConfig<Context>["botInfo"];
  /** Тести підставляють час. */
  now?: () => Date;
}

const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** Відповідь як у макеті BotChat: жирний заголовок, рядки, кнопки під повідомленням. */
function render(reply: ChatReply, botMessageId: string) {
  const keyboard = new InlineKeyboard();
  for (const button of reply.buttons) keyboard.text(button.label, `${button.action}:${botMessageId}`);
  return {
    text: [`<b>${escape(reply.head)}</b>`, ...reply.rows.map(escape)].join("\n"),
    options: { parse_mode: "HTML" as const, reply_markup: keyboard },
  };
}

export function createBot(token: string, appUrl: string, db: Db, options: BotOptions = {}): Bot {
  const bot = new Bot(token, { botInfo: options.botInfo });
  const now = options.now ?? (() => new Date());
  const open = (label: string, path = "/") => new InlineKeyboard().webApp(label, new URL(path, appUrl).toString());

  bot.command("start", async (ctx) => {
    if (ctx.from) await unblockBot(db, String(ctx.from.id));
    await ctx.reply(GREETING, { reply_markup: open("Відкрити халабуду") });
  });

  // Переслане чи написане: покупки, справа, подія або «Куди це покласти?».
  bot.chatType("private").on("message:text", async (ctx) => {
    if (ctx.message.text.startsWith("/")) return;
    const member = await botMember(db, String(ctx.from.id));
    // Незнайомій людині нічого не зберігаємо, навіть того, що вона писала.
    if (!member) {
      await ctx.reply(STRANGER);
      return;
    }
    const result = await takeMessage(db, now(), member, { chatId: String(ctx.chat.id), messageId: ctx.message.message_id, text: ctx.message.text });
    if (!result) return;
    const { text, options: extra } = render(result.reply, result.id);
    // Відповідаємо саме на це повідомлення: кнопки потім беруть текст звідти, а не з бази.
    await ctx.reply(text, { ...extra, reply_parameters: { message_id: ctx.message.message_id, allow_sending_without_reply: true } });
  });

  bot.on("callback_query:data", async (ctx) => {
    const [action, botMessageId] = ctx.callbackQuery.data.split(":");
    const owner = ACTIONS.includes(action as ChatAction) ? await chatOwner(db, String(ctx.from.id), botMessageId) : null;
    const message = ctx.callbackQuery.message;
    const original = message && "reply_to_message" in message ? message.reply_to_message : undefined;
    const reply = owner ? await chatAction(db, now(), owner, botMessageId, action as ChatAction, original?.text ?? null) : null;
    if (reply) {
      const { text, options: extra } = render(reply, botMessageId);
      await ctx.editMessageText(text, extra);
    }
    await ctx.answerCallbackQuery();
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
    const result = await readReceiptPdf(db, now(), member, new Uint8Array(await response.arrayBuffer()));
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
