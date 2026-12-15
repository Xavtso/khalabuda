import { GrammyError, InlineKeyboard, type Api } from "grammy";
import { SendFailure, type Sender } from "@/domain/notifications";

/** Доставка сповіщень ботом. Кнопка web_app відкриває застосунок одразу на потрібному екрані. */
export function telegramSender(api: Api, appUrl: string): Sender {
  return {
    async send(chatId, message) {
      const reply_markup = message.open
        ? new InlineKeyboard().webApp(message.button ?? "Відкрити", new URL(message.open, appUrl).toString())
        : undefined;
      try {
        await api.sendMessage(chatId, message.text, { reply_markup });
      } catch (error) {
        // Домен не знає про grammY: віддаємо лише код і скільки чекати.
        if (error instanceof GrammyError) throw new SendFailure(error.error_code, error.parameters?.retry_after, error.description);
        throw error;
      }
    },
  };
}
