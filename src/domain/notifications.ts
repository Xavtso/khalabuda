import type { Prisma } from "@/generated/prisma/client";
import type { Db } from "@/server/db";
import { planLines } from "./calendar";
import { shouldAskMeals } from "./menu";
import { eatTomorrow } from "./pantry";
import { MINUTE_MS, dateToDb, dayOfMonth, localDate, localTime, quietUntil, shiftDate, weekdayTitle } from "./time";

type Tx = Prisma.TransactionClient;

/** Що бачить людина в Telegram. open — шлях у застосунку для кнопки під повідомленням. */
export interface OutgoingMessage {
  text: string;
  open?: string;
  button?: string;
}

/** Канал доставки. Зараз бот, пізніше push; у тестах підміна. */
export interface Sender {
  send(chatId: string, message: OutgoingMessage): Promise<void>;
}

/** Відмова каналу: 429 з retryAfter у секундах, 403, коли людина заблокувала бота. */
export class SendFailure extends Error {
  constructor(
    readonly status: number,
    readonly retryAfter?: number,
    message = `send ${status}`,
  ) {
    super(message);
  }
}

// Просьби, торг, згода, «підтверди», черга й обмін днем: їх людина може вимкнути одним перемикачем (notifyRequests).
export type NoticeType =
  | "task.request"
  | "task.counter"
  | "task.agreed"
  | "task.confirm"
  | "task.queue"
  | "task.swap"
  | "task.swapAnswer"
  | "event.remind"
  | "wish.removed"
  | "digest";

/**
 * Ставить повідомлення в чергу. У тихі години воно чекає до їхнього кінця.
 * Той самий dedupeKey удруге нічого не додає.
 * Текст із «завтра» складаємо на день доставки: просьба о 23:10 прийде о 8:00, коли це вже «сьогодні».
 */
export async function notify(
  tx: Tx | Db,
  now: Date,
  membershipId: string,
  type: NoticeType,
  message: OutgoingMessage | ((deliveryDay: string) => OutgoingMessage),
  dedupeKey: string,
) {
  const member = await tx.membership.findFirst({
    where: { id: membershipId, leftAt: null },
    include: { space: true, user: { select: { botBlockedAt: true } } },
  });
  if (!member || member.user.botBlockedAt) return;
  if (type.startsWith("task.") && !member.notifyRequests) return;
  const sendAt = quietUntil(now, member.space.timezone, member.quietFrom, member.quietTo) ?? now;
  const payload = typeof message === "function" ? message(localDate(sendAt, member.space.timezone)) : message;
  await tx.notification.createMany({
    data: [{ membershipId, type, payload: payload as unknown as Prisma.InputJsonValue, dedupeKey, sendAt }],
    skipDuplicates: true,
  });
}

// Worker узяв запис і впав: за цей час інший його не чіпає, потім запис знову в черзі.
const LEASE_MS = 5 * MINUTE_MS;
const BATCH = 20;
// Хвилини до наступної спроби після незрозумілої помилки; після останньої здаємось.
const BACKOFF_MIN = [1, 5, 30, 120];

export interface DeliveryReport {
  sent: number;
  gaveUp: { id: string; error: string }[];
}

/**
 * Надсилає все, чому настав час. Два worker одночасно не візьмуть один запис:
 * забираємо їх через SKIP LOCKED і одразу відсуваємо sendAt.
 */
export async function deliverDue(db: Db, now: Date, sender: Sender): Promise<DeliveryReport> {
  const lease = new Date(now.getTime() + LEASE_MS);
  const claimed = await db.$queryRaw<{ id: string; membershipId: string; payload: Prisma.JsonValue; attempts: number }[]>`
    UPDATE "Notification" SET "attempts" = "attempts" + 1, "sendAt" = ${lease}
    WHERE "id" IN (
      SELECT "id" FROM "Notification"
      WHERE "sentAt" IS NULL AND "sendAt" <= ${now}
      ORDER BY "sendAt"
      LIMIT ${BATCH}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING "id", "membershipId", "payload", "attempts"`;

  const report: DeliveryReport = { sent: 0, gaveUp: [] };
  for (const item of claimed) {
    // Запис закриваємо через sentAt навіть без надсилання, щоб worker його більше не брав; причина в lastError.
    const close = (lastError: string | null) => db.notification.update({ where: { id: item.id }, data: { sentAt: now, lastError } });

    const member = await db.membership.findUnique({
      where: { id: item.membershipId },
      include: { user: { include: { identities: { where: { provider: "TELEGRAM" } } } } },
    });
    const chatId = member?.user.identities[0]?.providerUserId;
    if (!member || member.leftAt || member.user.botBlockedAt || !chatId) {
      await close("нікому надсилати");
      continue;
    }

    try {
      await sender.send(chatId, item.payload as unknown as OutgoingMessage);
      await close(null);
      report.sent++;
    } catch (error) {
      const status = error instanceof SendFailure ? error.status : 0;
      const text = error instanceof Error ? error.message : String(error);
      if (status === 429) {
        // Telegram сам каже, коли можна знову; це не наша помилка, тож спробу не рахуємо.
        const wait = Math.max(1, error instanceof SendFailure ? (error.retryAfter ?? 1) : 1);
        await db.notification.update({
          where: { id: item.id },
          data: { sendAt: new Date(now.getTime() + wait * 1000), attempts: { decrement: 1 }, lastError: text },
        });
      } else if (status === 403) {
        // Людина заблокувала бота: більше не пишемо, доки сама не натисне /start.
        await db.$transaction([
          db.user.update({ where: { id: member.userId }, data: { botBlockedAt: now } }),
          db.notification.update({ where: { id: item.id }, data: { sentAt: now, lastError: text } }),
        ]);
      } else if (item.attempts > BACKOFF_MIN.length) {
        await close(text);
        report.gaveUp.push({ id: item.id, error: text });
      } else {
        await db.notification.update({
          where: { id: item.id },
          data: { sendAt: new Date(now.getTime() + BACKOFF_MIN[item.attempts - 1] * MINUTE_MS), lastError: text },
        });
      }
    }
  }
  return report;
}

// ---------- Вечірнє зведення ----------

// Worker міг лежати саме о 20:30. Годину після цього ще надсилаємо, пізніше зведення вже ні до чого.
const DIGEST_WINDOW_MIN = 60;

function minutesOf(time: string): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

/** Кожному, в кого зараз час зведення, ставить його в чергу. Порожнє не надсилаємо. */
export async function enqueueDigests(db: Db, now: Date): Promise<void> {
  const members = await db.membership.findMany({
    where: { leftAt: null, digestAt: { not: null }, space: { deletedAt: null }, user: { botBlockedAt: null } },
    include: { space: true },
  });
  for (const member of members) {
    const zone = member.space.timezone;
    const since = minutesOf(localTime(now, zone)) - minutesOf(member.digestAt!);
    if (since < 0 || since >= DIGEST_WINDOW_MIN) continue;
    const today = localDate(now, zone);
    const key = `digest:${member.id}:${today}`;
    if (await db.notification.findUnique({ where: { dedupeKey: key }, select: { id: true } })) continue;
    const text = await digestText(db, member.id, today);
    if (!text) continue;
    // Кнопка одна: коли питаємо про їжу, вона веде одразу до вибору страв.
    const ask = text.includes(MEAL_QUESTION);
    await notify(db, now, member.id, "digest", ask ? { text, open: "/kitchen/ask", button: "Що їсти завтра" } : { text, open: "/", button: "Відкрити халабуду" }, key);
  }
}

const MEAL_QUESTION = "Що їсти завтра?";

/**
 * Зведення на завтра (4.8): плани всіх, твої справи, що краще зʼїсти, що чекає твого підтвердження
 * і питання «Що їсти завтра». Порожнє: null.
 */
export async function digestText(db: Db, membershipId: string, today: string): Promise<string | null> {
  const tomorrow = shiftDate(today, 1);
  const viewer = await db.membership.findUniqueOrThrow({ where: { id: membershipId }, include: { space: true } });
  const [plans, mine, waiting, eat, askMeals] = await Promise.all([
    planLines(db, viewer, tomorrow),
    db.task.findMany({
      where: { assigneeId: membershipId, status: "ACCEPTED", dueDate: dateToDb(tomorrow) },
      orderBy: { createdAt: "asc" },
    }),
    db.task.findMany({
      where: { createdById: membershipId, status: "SUBMITTED", assigneeId: { not: membershipId } },
      include: { assignee: { include: { user: { select: { displayName: true } } } } },
      orderBy: { updatedAt: "asc" },
    }),
    eatTomorrow(db, viewer.spaceId, tomorrow),
    shouldAskMeals(db, viewer, tomorrow),
  ]);
  if (plans.length === 0 && mine.length === 0 && waiting.length === 0 && eat.length === 0 && !askMeals) return null;

  const blocks = [`Завтра, ${weekdayTitle(tomorrow).toLowerCase()}, ${dayOfMonth(tomorrow)}`];
  if (plans.length) blocks.push(["Плани", ...plans].join("\n"));
  if (mine.length) {
    blocks.push(["Твої справи", ...mine.map((t) => `• ${t.title}${t.reward && t.createdById !== membershipId ? ` · ${t.reward}` : ""}`)].join("\n"));
  }
  if (eat.length) blocks.push(["Краще зʼїсти завтра", ...eat.map((name) => `• ${name}`)].join("\n"));
  if (waiting.length) {
    blocks.push(["Чекає твого підтвердження", ...waiting.map((t) => `• ${t.title} · ${t.assignee?.user.displayName ?? ""}`)].join("\n"));
  }
  if (askMeals) blocks.push(`${MEAL_QUESTION} Скажи, чого хочеш, і решту вирішать без тебе.`);
  return blocks.join("\n\n");
}

