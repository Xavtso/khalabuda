import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Bot } from "grammy";
import { createBot } from "@/bot";
import { readMessage, type Reading } from "@/domain/chat/read";
import { resetDb, testDb } from "../helpers/db";
import { NOW, household, person } from "../helpers/people";

// T27. Таблиця: повідомлення з сімейного чату, імена замінені. Сьогодні вівторок, 15 грудня 2026, 10:00.
// Поки це вигадані повідомлення: справжні 15 Віталій дасть до етапу 10 (розділ 8 плану).
const ZONE = "Europe/Kyiv";
const shop = (
  ...items: [string, number | null, string | null, string | null][]
): Reading => ({
  kind: "shopping",
  items: items.map(
    ([name, amount, unit, details]) =>
      ({ name, amount, unit, details }) as never,
  ),
});
const event = (title: string, date: string, start: string): Reading => ({
  kind: "event",
  event: { title, date, start, minutes: 60, repeat: "NONE" },
});
const task = (title: string, date: string | null = null): Reading => ({
  kind: "task",
  title,
  date,
});
const unknown: Reading = { kind: "unknown" };

const TABLE: [string, Reading][] = [
  [
    "Купи молока і 2 батони, будь ласка",
    shop(["Молоко", null, null, null], ["Батон", 2, "шт", null]),
  ],
  [
    "купи сир 300 г і яйця",
    shop(["Сир", null, null, "300 г"], ["Яйця", null, null, null]),
  ],
  [
    "Купіть хліба та 2 пачки масла",
    shop(["Хліб", null, null, null], ["Масло", 2, "пачка", null]),
  ],
  [
    "Купи 1 кг яблук, кави і солі",
    shop(
      ["Яблука", 1, "кг", null],
      ["Кава", null, null, null],
      ["Сіль", null, null, null],
    ),
  ],
  [
    "Купи помідорів, огірків і картоплі",
    shop(
      ["Помідори", null, null, null],
      ["Огірки", null, null, null],
      ["Картопля", null, null, null],
    ),
  ],
  ["Стоматолог у пʼятницю о 10", event("Стоматолог", "2026-12-18", "10:00")],
  [
    "Шановні батьки! Збори в четвер о 18:00, кабінет 12",
    event("Шановні батьки! Збори, кабінет 12", "2026-12-17", "18:00"),
  ],
  [
    "Завтра о 19:30 вечеря в Марти",
    event("Вечеря в Марти", "2026-12-16", "19:30"),
  ],
  ["Полагодити полицю", task("Полагодити полицю")],
  ["Записатись до лікаря завтра", task("Записатись до лікаря", "2026-12-16")],
  [
    "Не забути подзвонити бабусі в суботу",
    task("Не забути подзвонити бабусі", "2026-12-19"),
  ],
  ["Винести сміття", task("Винести сміття")],
  ["Ключі під килимком", unknown],
  // День без години — ще не подія.
  ["Тренування в суботу", unknown],
  ["Купи", unknown],
];

describe("T27. Що куди: таблиця", () => {
  for (const [text, expected] of TABLE) {
    it(text, () => expect(readMessage(text, NOW, ZONE)).toEqual(expected));
  }
});

// ---------- Бот наживо, Telegram підмінений ----------

const BOT_INFO = {
  id: 1,
  is_bot: true as const,
  first_name: "Халабуда",
  username: "test_halabuda_bot",
  can_join_groups: false,
  can_read_all_group_messages: false,
  supports_inline_queries: false,
  can_connect_to_business: false,
  has_main_web_app: false,
};

interface Sent {
  method: string;
  payload: Record<string, unknown>;
}

function fakeBot(): { bot: Bot; sent: Sent[] } {
  const bot = createBot("1:test", "https://halabuda.test", testDb, {
    botInfo: BOT_INFO as never,
    now: () => NOW,
  });
  const sent: Sent[] = [];
  bot.api.config.use(async (_prev, method, payload) => {
    sent.push({ method, payload: payload as Record<string, unknown> });
    const result =
      method === "sendMessage"
        ? {
            message_id: 5000 + sent.length,
            date: 0,
            chat: { id: 1, type: "private" },
            text: "",
          }
        : true;
    return { ok: true, result } as never;
  });
  return { bot, sent };
}

let update = 0;
const chat = (telegramId: number) => ({
  id: telegramId,
  type: "private" as const,
  first_name: "Хтось",
});
const from = (telegramId: number) => ({
  id: telegramId,
  is_bot: false,
  first_name: "Хтось",
});

// Оновлення Telegram складені вручну й неповні, тож перед grammY приводимо тип.
const message = (telegramId: number, messageId: number, text: string) =>
  ({
    update_id: ++update,
    message: {
      message_id: messageId,
      date: 0,
      chat: chat(telegramId),
      from: from(telegramId),
      text,
    },
  }) as never;

/** Натискання кнопки під відповіддю бота, яка відповідала на повідомлення з текстом original. */
const press = (telegramId: number, data: string, original: string) =>
  ({
    update_id: ++update,
    callback_query: {
      id: `cb${update}`,
      from: from(telegramId),
      chat_instance: "x",
      data,
      message: {
        message_id: 9000,
        date: 0,
        chat: chat(telegramId),
        text: "відповідь бота",
        reply_to_message: {
          message_id: 1,
          date: 0,
          chat: chat(telegramId),
          text: original,
        },
      },
    },
  }) as never;

const buttonsOf = (sent: Sent) =>
  (
    (
      sent.payload.reply_markup as {
        inline_keyboard: { text: string; callback_data: string }[][];
      }
    ).inline_keyboard ?? []
  ).flat();

async function withTelegram(name: string, telegramId: number) {
  const who = await person(name);
  await testDb.authIdentity.create({
    data: {
      userId: who.userId,
      provider: "TELEGRAM",
      providerUserId: String(telegramId),
    },
  });
  return who;
}

const waiting = (spaceId: string) =>
  testDb.shoppingItem
    .findMany({
      where: { spaceId, boughtAt: null },
      include: { product: true },
      orderBy: { createdAt: "asc" },
    })
    .then((rows) => rows.map((r) => r.product.name));

describe("T27. Що куди: бот", () => {
  beforeEach(resetDb);
  afterAll(() => testDb.$disconnect());

  it("«Купи молока і 2 батони» лежить у покупках двома рядками; повторна доставка нічого не додає", async () => {
    const taras = await withTelegram("Тарас", 701);
    const space = await household(taras);
    const { bot, sent } = fakeBot();

    const forwarded = message(701, 11, "Купи молока і 2 батони, будь ласка");
    await bot.handleUpdate(forwarded);
    // Telegram доставляє те саме повідомлення вдруге з новим update_id.
    await bot.handleUpdate({
      ...(forwarded as object),
      update_id: ++update,
    } as never);

    expect(await waiting(space.id)).toEqual(["Молоко", "Батон"]);
    expect(await testDb.botMessage.count()).toBe(1);
    const replies = sent.filter((s) => s.method === "sendMessage");
    expect(replies).toHaveLength(1);
    expect(replies[0].payload.text).toBe(
      "<b>Уже в покупках</b>\nМолоко\nБатон, 2 шт",
    );
    expect(buttonsOf(replies[0]).map((b) => b.text)).toEqual(["Повернути"]);
  });

  it("«Повернути» прибирає лише своє: молоко, що вже чекало, і чужі покупки лишаються", async () => {
    const taras = await withTelegram("Тарас", 701);
    const olya = await withTelegram("Оля", 702);
    const space = await household(taras, [
      { userId: olya.userId, plaid: "BLUE" },
    ]);
    const { bot, sent } = fakeBot();

    await bot.handleUpdate(message(702, 21, "Купи молока"));
    const text = "Купи молока і хліба";
    await bot.handleUpdate(message(701, 22, text));
    expect(await waiting(space.id)).toEqual(["Молоко", "Хліб"]);

    const undo = buttonsOf(sent.filter((s) => s.method === "sendMessage")[1])[0]
      .callback_data;
    // Чужа кнопка нічого не робить.
    await bot.handleUpdate(press(702, undo, text));
    expect(await waiting(space.id)).toEqual(["Молоко", "Хліб"]);

    await bot.handleUpdate(press(701, undo, text));
    expect(await waiting(space.id)).toEqual(["Молоко"]);
    const edited = sent.filter((s) => s.method === "editMessageText");
    expect(edited.map((s) => s.payload.text)).toEqual(["<b>Прибрано</b>"]);

    // «Повернути» після «Прибрано» кладе назад, і знову лише хліб.
    await bot.handleUpdate(
      press(701, buttonsOf(edited[0])[0].callback_data, text),
    );
    expect(await waiting(space.id)).toEqual(["Молоко", "Хліб"]);
  });

  it("подія лягає в календар лише після «Додати в календар»; невідоме питає «Куди це покласти?»", async () => {
    const taras = await withTelegram("Тарас", 701);
    const space = await household(taras);
    const { bot, sent } = fakeBot();

    const school = "Шановні батьки! Збори в четвер о 18:00, кабінет 12";
    await bot.handleUpdate(message(701, 31, school));
    const suggestion = sent.filter((s) => s.method === "sendMessage")[0];
    expect(suggestion.payload.text).toBe(
      "<b>Схоже на подію</b>\nШановні батьки! Збори, кабінет 12\nчетвер, 17 грудня, 18:00",
    );
    expect(await testDb.event.count({ where: { spaceId: space.id } })).toBe(0);
    const add = buttonsOf(suggestion).find(
      (b) => b.text === "Додати в календар",
    )!.callback_data;
    await bot.handleUpdate(press(701, add, school));
    await bot.handleUpdate(press(701, add, school));
    expect(await testDb.event.count({ where: { spaceId: space.id } })).toBe(1);

    await bot.handleUpdate(message(701, 32, "Ключі під килимком"));
    const asked = sent.filter((s) => s.method === "sendMessage")[1];
    expect(asked.payload.text).toBe("<b>Куди це покласти?</b>");
    const asTask = buttonsOf(asked).find(
      (b) => b.text === "Справа",
    )!.callback_data;
    await bot.handleUpdate(press(701, asTask, "Ключі під килимком"));
    expect(
      await testDb.task.findMany({
        where: { spaceId: space.id },
        select: { title: true },
      }),
    ).toEqual([{ title: "Ключі під килимком" }]);
  });

  it("незнайомій людині бот ввічливо відповідає і нічого не зберігає", async () => {
    // Халабуда в базі є, але не цієї людини.
    await household(await withTelegram("Тарас", 701));
    const productsBefore = await testDb.product.count();
    const { bot, sent } = fakeBot();
    await bot.handleUpdate(message(999, 41, "Купи молока"));

    expect(sent.map((s) => [s.method, s.payload.text])).toEqual([
      [
        "sendMessage",
        "Вибач, я допомагаю лише тим, хто живе в халабуді. Попроси запрошення в когось із домашніх.",
      ],
    ]);
    expect(await testDb.botMessage.count()).toBe(0);
    expect(await testDb.shoppingItem.count()).toBe(0);
    expect(await testDb.product.count()).toBe(productsBefore);
  });
});
