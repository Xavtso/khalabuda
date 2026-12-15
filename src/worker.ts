import { createBot } from "@/bot";
import { reportError } from "@/server/report";

const token = process.env.BOT_TOKEN ?? "";
const appUrl = process.env.APP_URL ?? "";

if (!token) throw new Error("BOT_TOKEN порожній: worker без бота не має сенсу");
// Telegram відкидає кнопку web_app з http-адресою, і /start мовчки не відповідав би.
if (!appUrl.startsWith("https://")) throw new Error("APP_URL має починатися з https://");

// Після незрозумілого збою стан процесу невідомий: кажемо адміністраторові й виходимо, Docker перезапустить.
async function crash(error: unknown) {
  await reportError("worker", error);
  process.exit(1);
}
process.on("unhandledRejection", crash);
process.on("uncaughtException", crash);

const bot = createBot(token, appUrl);

// Docker шле SIGTERM: даємо боту дочитати поточне оновлення, інакше Telegram надішле його вдруге.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => void bot.stop());
}

await bot.start({ onStart: (me) => console.log(`worker: бот @${me.username} слухає`) }).catch(crash);
