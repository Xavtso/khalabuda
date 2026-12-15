import { randomUUID } from "node:crypto";
import type { BotMessage } from "@/generated/prisma/client";
import type { Db } from "@/server/db";
import { EVENT_TITLE_MAX, createEvent } from "./calendar";
import { readAs, readMessage, type ChatKind, type Reading } from "./chat/read";
import { isUniqueViolation } from "./errors";
import { findMembership, isUuid, type Member } from "./members";
import { itemDetails } from "./products/amount";
import { addItem } from "./shopping";
import { TITLE_MAX, createTask } from "./tasks";
import { dayName, dayOfMonth, localDate, weekdayOf } from "./time";

// Чат із ботом (етап 10). Текст повідомлення не зберігаємо: лише що з нього вийшло (BotMessage),
// щоб спрацювало «Повернути». Для кнопок бот бере текст із повідомлення, на яке сам відповів.

export type ChatAction = "undo" | "redo" | "add" | "drop" | ChatKind;

export interface ChatButton {
  label: string;
  action: ChatAction;
}

/** Відповідь бота: заголовок, рядки й кнопки. Як це надрукувати, вирішує бот. */
export interface ChatReply {
  head: string;
  rows: string[];
  buttons: ChatButton[];
}

export interface IncomingMessage {
  chatId: string;
  messageId: number;
  text: string;
}

const UNDO: ChatButton = { label: "Повернути", action: "undo" };
const ASK: ChatReply = {
  head: "Куди це покласти?",
  rows: [],
  buttons: [
    { label: "Покупка", action: "shopping" },
    { label: "Справа", action: "task" },
    { label: "Подія", action: "event" },
  ],
};
const GONE: ChatReply = { head: "Прибрано", rows: [], buttons: [{ label: "Повернути", action: "redo" }] };

/** Переслане буває довгим, а назва справи чи події коротка: ріжемо по слову. */
function shorten(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 1)).trimEnd()}…`;
}

const WEEKDAYS = ["понеділок", "вівторок", "середа", "четвер", "пʼятниця", "субота", "неділя"];

/** «четвер, 17 грудня, 18:00». */
function eventWhen(date: string, start: string | null): string {
  const day = `${WEEKDAYS[weekdayOf(date) - 1]}, ${dayOfMonth(date)}`;
  return start ? `${day}, ${start}` : day;
}

// ---------- Що робимо з прочитаним ----------

type Done = { resultIds: string[]; reply: ChatReply };

async function putShopping(db: Db, now: Date, actor: Member, reading: Extract<Reading, { kind: "shopping" }>): Promise<Done> {
  const resultIds: string[] = [];
  const rows: string[] = [];
  for (const line of reading.items) {
    const result = await addItem(db, now, actor, { id: randomUUID(), ...line, brand: null, priority: "NEED" });
    // Те, що вже чекало в списку, — не наше: «Повернути» його не чіпає.
    if (!result.existed) resultIds.push(result.item.id);
    const details = itemDetails({ amount: line.amount, unit: line.unit, details: line.details, brand: null });
    rows.push(details ? `${result.name}, ${details}` : result.name);
  }
  return { resultIds, reply: { head: "Уже в покупках", rows, buttons: [UNDO] } };
}

async function putTask(db: Db, now: Date, actor: Member, reading: Extract<Reading, { kind: "task" }>): Promise<Done> {
  const task = await createTask(db, now, actor, {
    id: randomUUID(),
    title: shorten(reading.title, TITLE_MAX),
    dueDate: reading.date,
    assigneeId: actor.id,
    reward: null,
  });
  const rows = [task.title];
  if (reading.date) rows.push(dayName(reading.date, localDate(now, actor.space.timezone)));
  return { resultIds: [task.id], reply: { head: "Уже у твоїх справах", rows, buttons: [UNDO] } };
}

function eventRows(reading: Extract<Reading, { kind: "event" }>): string[] {
  return [shorten(reading.event.title, EVENT_TITLE_MAX), eventWhen(reading.event.date, reading.event.start)];
}

/** Подію не кладемо одразу: дата з чужого тексту частіше помиляється, тож спершу «Додати в календар». */
function suggestEvent(reading: Extract<Reading, { kind: "event" }>): ChatReply {
  return {
    head: "Схоже на подію",
    rows: eventRows(reading),
    buttons: [
      { label: "Додати в календар", action: "add" },
      { label: "Не треба", action: "drop" },
    ],
  };
}

async function putEvent(db: Db, now: Date, actor: Member, reading: Extract<Reading, { kind: "event" }>): Promise<Done> {
  const { id } = await createEvent(db, now, actor, {
    id: randomUUID(),
    ...reading.event,
    title: shorten(reading.event.title || "Подія", EVENT_TITLE_MAX),
    remind: "DAY",
    surprise: false,
    members: [actor.id],
  });
  return { resultIds: [id], reply: { head: "Уже в календарі", rows: eventRows(reading), buttons: [UNDO] } };
}

/** Покупки й справи кладемо одразу, подію лише пропонуємо, невідоме — питаємо. */
async function put(db: Db, now: Date, actor: Member, reading: Reading): Promise<Done> {
  if (reading.kind === "shopping") return putShopping(db, now, actor, reading);
  if (reading.kind === "task") return putTask(db, now, actor, reading);
  if (reading.kind === "event") return { resultIds: [], reply: suggestEvent(reading) };
  return { resultIds: [], reply: ASK };
}

const TYPES: Record<Reading["kind"], string> = { shopping: "SHOPPING", task: "TASK", event: "EVENT", unknown: "ASKED" };
const KINDS: Record<string, ChatKind> = { SHOPPING: "shopping", TASK: "task", EVENT: "event" };

// ---------- Повідомлення ----------

/**
 * Нове повідомлення в чаті бота. Telegram може доставити те саме двічі: другий раз нічого
 * не створює й не відповідає (null). Помилка посередині звільняє повідомлення для повтору.
 */
export async function takeMessage(db: Db, now: Date, actor: Member, message: IncomingMessage): Promise<{ id: string; reply: ChatReply } | null> {
  let claim: BotMessage;
  try {
    claim = await db.botMessage.create({ data: { membershipId: actor.id, chatId: message.chatId, messageId: message.messageId } });
  } catch (error) {
    if (isUniqueViolation(error)) return null;
    throw error;
  }
  try {
    const reading = readMessage(message.text, now, actor.space.timezone);
    const done = await put(db, now, actor, reading);
    await db.botMessage.update({ where: { id: claim.id }, data: { resultType: TYPES[reading.kind], resultIds: done.resultIds } });
    return { id: claim.id, reply: done.reply };
  } catch (error) {
    await db.botMessage.delete({ where: { id: claim.id } }).catch(() => undefined);
    throw error;
  }
}

/** Прибирає лише те, що створило саме це повідомлення, і лише поки воно ще не стало чимось іншим. */
async function removeResults(db: Db, actor: Member, message: BotMessage) {
  const ids = message.resultIds;
  if (ids.length === 0) return;
  const where = { id: { in: ids }, spaceId: actor.spaceId };
  if (message.resultType === "SHOPPING") await db.shoppingItem.deleteMany({ where: { ...where, boughtAt: null } });
  if (message.resultType === "TASK") await db.task.deleteMany({ where: { ...where, createdById: actor.id, status: { notIn: ["DONE", "SUBMITTED"] } } });
  if (message.resultType === "EVENT") await db.event.deleteMany({ where: { ...where, createdById: actor.id } });
}

/**
 * Кнопка під відповіддю бота. text — повідомлення, на яке бот відповідав; немає його (видалили) —
 * дії, яким треба текст, не виконуються. Повертає нову відповідь для того самого повідомлення.
 */
export async function chatAction(db: Db, now: Date, actor: Member, botMessageId: string, action: ChatAction, text: string | null): Promise<ChatReply | null> {
  if (!isUuid(botMessageId)) return null;
  const message = await db.botMessage.findFirst({ where: { id: botMessageId, membershipId: actor.id } });
  if (!message) return null;
  const zone = actor.space.timezone;
  const kind = message.resultType ? KINDS[message.resultType] : undefined;
  const save = (data: { resultType?: string; resultIds: string[]; undoneAt: Date | null }) => db.botMessage.update({ where: { id: message.id }, data });

  if (action === "undo") {
    await removeResults(db, actor, message);
    // Подія з календаря повертається пропозицією, як у макеті; решта — «Прибрано».
    if (kind === "event" && message.resultIds.length && text) {
      await save({ resultIds: [], undoneAt: null });
      const reading = readAs("event", text, now, zone);
      return reading.kind === "event" ? suggestEvent(reading) : GONE;
    }
    await save({ resultIds: [], undoneAt: now });
    return GONE;
  }
  if (action === "drop") {
    await save({ resultIds: [], undoneAt: now });
    return GONE;
  }
  if (!text) return null;

  if (action === "add") {
    // Подвійне натискання не додає другу подію.
    if (kind !== "event" || message.resultIds.length || message.undoneAt) return null;
    const reading = readAs("event", text, now, zone);
    if (reading.kind !== "event") return null;
    const done = await putEvent(db, now, actor, reading);
    await save({ resultIds: done.resultIds, undoneAt: null });
    return done.reply;
  }
  if (action === "redo") {
    if (!message.undoneAt || !kind) return null;
    const done = await put(db, now, actor, readAs(kind, text, now, zone));
    await save({ resultIds: done.resultIds, undoneAt: null });
    return done.reply;
  }
  // «Покупка», «Справа» чи «Подія» на «Куди це покласти?».
  if (message.resultType !== "ASKED") return null;
  const reading = readAs(action, text, now, zone);
  if (reading.kind === "unknown") return ASK;
  const done = await put(db, now, actor, reading);
  await save({ resultType: TYPES[reading.kind], resultIds: done.resultIds, undoneAt: null });
  return done.reply;
}

/**
 * Хто натиснув кнопку: людина з цим Telegram id, яка досі живе в халабуді, де писала боту.
 * Чуже, старе й неіснуюче — null.
 */
export async function chatOwner(db: Db, telegramId: string, botMessageId: string): Promise<Member | null> {
  if (!isUuid(botMessageId)) return null;
  const message = await db.botMessage.findFirst({
    where: { id: botMessageId, membership: { user: { identities: { some: { provider: "TELEGRAM", providerUserId: telegramId } } } } },
    include: { membership: true },
  });
  if (!message) return null;
  return findMembership(db, message.membership.userId, message.membership.spaceId).catch(() => null);
}
