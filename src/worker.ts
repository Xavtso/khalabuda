import { createBot } from "@/bot";
import { telegramSender } from "@/bot/sender";
import { enqueueEventReminders } from "@/domain/calendar";
import { deliverDue, enqueueDigests } from "@/domain/notifications";
import { syncPhoneCalendars } from "@/domain/phone-calendars";
import { db } from "@/server/db";
import { fetchIcs, sealer } from "@/server/ics-fetch";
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

const bot = createBot(token, appUrl, db);
const sender = telegramSender(bot.api, appUrl);

// Розклад (розділ 2 плану): раз на хвилину зведення, нагадування про події, черга сповіщень і календарі телефона.
const TICK_MS = 60_000;
let busy = false;
async function tick() {
  // Повільний Telegram не має запустити друге коло поверх першого.
  if (busy) return;
  busy = true;
  try {
    const now = new Date();
    await enqueueDigests(db, now);
    await enqueueEventReminders(db, now);
    const report = await deliverDue(db, now, sender);
    for (const failed of report.gaveUp) await reportError("сповіщення", new Error(`${failed.id}: ${failed.error}`));
    // Календарі телефона: кожен не частіше ніж раз на 15 хв, функція сама вибирає, чия черга.
    await syncPhoneCalendars(db, now, fetchIcs, sealer);
  } catch (error) {
    await reportError("розклад", error);
  } finally {
    busy = false;
  }
}
const timer = setInterval(() => void tick(), TICK_MS);
void tick();

// Docker шле SIGTERM: даємо боту дочитати поточне оновлення, інакше Telegram надішле його вдруге.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    clearInterval(timer);
    void bot.stop();
  });
}

await bot.start({ onStart: (me) => console.log(`worker: бот @${me.username} слухає`) }).catch(crash);
