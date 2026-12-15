import type { Plaid, Prisma, RepeatFreq, Task, TaskSeries } from "@/generated/prisma/client";
import type { Db } from "@/server/db";
import { conflict, invalid, isUniqueViolation, notFound } from "./errors";
import { isUuid, type Member } from "./members";
import { notify } from "./notifications";
import {
  dateFromDb,
  dateToDb,
  dayWhen,
  firstOnOrAfter,
  localDate,
  nextAfter,
  pastDay,
  queueDay,
  scheduleText,
  type RepeatRule,
} from "./time";

// Черги й повтори за розділом 4.2 плану. У серії завжди не більше однієї відкритої справи (constraints.sql).

type Tx = Prisma.TransactionClient;

export const TITLE_MAX = 120;
export const REWARD_MAX = 60;
const QUEUE_MAX = 6;
// Скільки днів показуємо в черзі на екрані справи і в формі.
const AHEAD = 4;
const HISTORY = 3;

export interface SeriesInput {
  title: string;
  freq: RepeatFreq;
  weekdays: number[];
  reward: string | null;
  /** Мешканці в порядку черги. Один — повтор без черги, жодного — «Будь-хто». */
  queue: string[];
}

export interface Person {
  id: string;
  name: string;
  plaid: Plaid | null;
}

interface QueueMember {
  membershipId: string;
  position: number;
  ready: boolean; // погодився і не вийшов
}

const ruleOf = (s: Pick<TaskSeries, "freq" | "weekdays" | "monthDay">): RepeatRule => ({ freq: s.freq, weekdays: s.weekdays, monthDay: s.monthDay });

function clean(input: SeriesInput) {
  const title = input.title.trim();
  const reward = input.reward?.trim() || null;
  if (!title || title.length > TITLE_MAX || (reward?.length ?? 0) > REWARD_MAX) throw invalid();
  const weekdays = [...new Set(input.weekdays)].sort((a, b) => a - b);
  if (input.freq === "WEEKLY" && (weekdays.length === 0 || weekdays.some((d) => !Number.isInteger(d) || d < 1 || d > 7))) throw invalid();
  const queue = [...new Set(input.queue)];
  if (queue.length !== input.queue.length || queue.length > QUEUE_MAX || queue.some((id) => !isUuid(id))) throw invalid();
  return { title, reward, freq: input.freq, weekdays: input.freq === "WEEKLY" ? weekdays : [], queue };
}

async function checkQueue(tx: Tx, actor: Member, queue: string[]) {
  const found = await tx.membership.count({ where: { id: { in: queue }, spaceId: actor.spaceId, leftAt: null } });
  if (found !== queue.length) throw invalid();
}

async function queueOf(tx: Tx | Db, seriesId: string): Promise<QueueMember[]> {
  const rows = await tx.taskSeriesMember.findMany({
    where: { seriesId },
    include: { membership: { select: { leftAt: true } } },
    orderBy: { position: "asc" },
  });
  return rows.map((r) => ({ membershipId: r.membershipId, position: r.position, ready: !!r.acceptedAt && !r.membership.leftAt }));
}

/** Наступний за порядком серед тих, хто погодився і не вийшов. inclusive — можна й того, хто на cursor. */
function nextReady(queue: QueueMember[], cursor: number, inclusive: boolean): QueueMember | null {
  const ready = queue.filter((m) => m.ready);
  if (ready.length === 0) return null;
  return ready.find((m) => (inclusive ? m.position >= cursor : m.position > cursor)) ?? ready[0];
}

function previousReady(queue: QueueMember[], cursor: number): QueueMember | null {
  const ready = queue.filter((m) => m.ready);
  if (ready.length === 0) return null;
  return [...ready].reverse().find((m) => m.position < cursor) ?? ready[ready.length - 1];
}

/** Хто робить наступний хід: звичайний за чергою, або той, хто віддав свій день, якщо черга дійшла до того, хто його взяв. */
function assign(series: Pick<TaskSeries, "swapGiverId" | "swapTakerId">, regular: QueueMember, queue: QueueMember[]) {
  const giverReady = queue.some((m) => m.membershipId === series.swapGiverId && m.ready);
  if (series.swapTakerId === regular.membershipId && series.swapGiverId && giverReady) {
    return { assigneeId: series.swapGiverId, swapUsed: true };
  }
  return { assigneeId: regular.membershipId, swapUsed: false };
}

function openTaskOf(tx: Tx | Db, seriesId: string) {
  return tx.task.findFirst({ where: { seriesId, status: { in: ["OPEN", "ACCEPTED"] } } });
}

async function createOccurrence(tx: Tx, now: Date, series: TaskSeries, dueDate: string, assigneeId: string | null) {
  return tx.task.create({
    data: {
      // Той самий момент, що й «Зроблено» попередньої: так «Повернути» знає, яку справу прибрати.
      createdAt: now,
      spaceId: series.spaceId,
      seriesId: series.id,
      createdById: series.createdById,
      assigneeId,
      title: series.title,
      reward: assigneeId === series.createdById ? null : series.reward,
      status: assigneeId ? "ACCEPTED" : "OPEN",
      dueDate: dateToDb(dueDate),
    },
  });
}

/** Перша справа серії: щойно в черзі є хтось, хто погодився. «Будь-хто» — одразу в «Хто зробить?». */
async function openFirst(tx: Tx, now: Date, series: TaskSeries, zone: string) {
  if (await openTaskOf(tx, series.id)) return;
  const queue = await queueOf(tx, series.id);
  const date = firstOnOrAfter(ruleOf(series), localDate(now, zone));
  if (queue.length === 0) {
    await createOccurrence(tx, now, series, date, null);
    return;
  }
  const regular = nextReady(queue, series.cursor, true);
  if (!regular) return;
  await tx.taskSeries.update({ where: { id: series.id }, data: { cursor: regular.position } });
  await createOccurrence(tx, now, series, date, regular.membershipId);
}

async function lockSeries(tx: Tx, actor: Member, seriesId: string): Promise<TaskSeries> {
  if (!isUuid(seriesId)) throw notFound();
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "TaskSeries" WHERE "id" = ${seriesId}::uuid AND "spaceId" = ${actor.spaceId}::uuid FOR UPDATE`;
  if (rows.length === 0) throw notFound();
  return tx.taskSeries.findUniqueOrThrow({ where: { id: seriesId } });
}

/** Чужа чи неіснуюча серія: 404 раніше, ніж обробник прочитає тіло. */
export async function findSeries(db: Db, actor: Member, seriesId: string) {
  if (!isUuid(seriesId)) throw notFound();
  const series = await db.taskSeries.findFirst({ where: { id: seriesId, spaceId: actor.spaceId } });
  if (!series) throw notFound();
  return series;
}

// ---------- Створення, згода, зміна ----------

export async function createSeries(db: Db, now: Date, actor: Member, input: SeriesInput & { id: string }) {
  if (!isUuid(input.id)) throw invalid();
  const data = clean(input);
  const zone = actor.space.timezone;
  const today = localDate(now, zone);
  // Повтор того самого запиту повертає вже створене; чужий id — ні.
  const again = async () => {
    const existing = await db.taskSeries.findUnique({ where: { id: input.id }, select: { spaceId: true, createdById: true } });
    if (existing?.spaceId === actor.spaceId && existing.createdById === actor.id) return { id: input.id };
    throw conflict();
  };
  if (await db.taskSeries.findUnique({ where: { id: input.id }, select: { id: true } })) return again();

  try {
    await db.$transaction(async (tx) => {
      await checkQueue(tx, actor, data.queue);
      const series = await tx.taskSeries.create({
        data: {
          id: input.id,
          spaceId: actor.spaceId,
          createdById: actor.id,
          title: data.title,
          reward: data.reward,
          freq: data.freq,
          weekdays: data.weekdays,
          monthDay: data.freq === "MONTHLY" ? Number(today.slice(8, 10)) : null,
          startDate: dateToDb(today),
        },
      });
      await tx.taskSeriesMember.createMany({
        data: data.queue.map((membershipId, position) => ({
          seriesId: series.id,
          spaceId: actor.spaceId,
          membershipId,
          position,
          // Хто запускає чергу, уже згоден; решта погоджуються один раз.
          acceptedAt: membershipId === actor.id ? now : null,
        })),
      });
      for (const membershipId of data.queue) if (membershipId !== actor.id) await invite(tx, now, series, actor, membershipId);
      await openFirst(tx, now, series, zone);
    });
  } catch (error) {
    if (isUniqueViolation(error)) return again();
    throw error;
  }
  return { id: input.id };
}

async function invite(tx: Tx, now: Date, series: TaskSeries, author: Member, to: string) {
  const name = await displayName(tx, author.id);
  await notify(
    tx,
    now,
    to,
    "task.queue",
    { text: `${name} кличе тебе в чергу: ${series.title}\n${scheduleText(ruleOf(series))}`, open: `/chores/${series.id}?space=${series.spaceId}`, button: "Відкрити" },
    `task.queue:${series.id}:${to}`,
  );
}

async function displayName(tx: Tx, membershipId: string) {
  const m = await tx.membership.findUniqueOrThrow({ where: { id: membershipId }, include: { user: { select: { displayName: true } } } });
  return m.user.displayName;
}

/** «Погоджуюсь» або «Не буду» на запрошення в чергу. Погоджуються один раз. */
export async function answerInvite(db: Db, now: Date, actor: Member, seriesId: string, agree: boolean) {
  await db.$transaction(async (tx) => {
    const series = await lockSeries(tx, actor, seriesId);
    if (series.archivedAt) throw conflict();
    const row = await tx.taskSeriesMember.findUnique({ where: { seriesId_membershipId: { seriesId, membershipId: actor.id } } });
    if (!row || row.acceptedAt) throw conflict();
    if (agree) {
      await tx.taskSeriesMember.update({ where: { seriesId_membershipId: { seriesId, membershipId: actor.id } }, data: { acceptedAt: now } });
      await openFirst(tx, now, series, actor.space.timezone);
      return;
    }
    await tx.taskSeriesMember.delete({ where: { seriesId_membershipId: { seriesId, membershipId: actor.id } } });
    // Повтор лише для цієї людини, а вона відмовилась: серія нікому не потрібна.
    if ((await tx.taskSeriesMember.count({ where: { seriesId } })) === 0) await tx.taskSeries.update({ where: { id: seriesId }, data: { archivedAt: now } });
  });
}

/**
 * «Змінити» серію. Розклад і склад міняються з наступного разу: поточна відкрита справа лишається як є.
 * Нові люди в черзі погоджуються так само, як на початку.
 */
export async function editSeries(db: Db, now: Date, actor: Member, seriesId: string, input: SeriesInput) {
  const data = clean(input);
  await db.$transaction(async (tx) => {
    const series = await lockSeries(tx, actor, seriesId);
    if (series.createdById !== actor.id || series.archivedAt) throw conflict();
    await checkQueue(tx, actor, data.queue);

    const before = await tx.taskSeriesMember.findMany({ where: { seriesId }, orderBy: { position: "asc" } });
    const accepted = new Map(before.map((m) => [m.membershipId, m.acceptedAt]));
    const atCursor = before.find((m) => m.position === series.cursor)?.membershipId;
    await tx.taskSeriesMember.deleteMany({ where: { seriesId } });
    await tx.taskSeriesMember.createMany({
      data: data.queue.map((membershipId, position) => ({
        seriesId,
        spaceId: actor.spaceId,
        membershipId,
        position,
        acceptedAt: accepted.has(membershipId) ? accepted.get(membershipId) : membershipId === actor.id ? now : null,
      })),
    });
    const today = localDate(now, actor.space.timezone);
    const updated = await tx.taskSeries.update({
      where: { id: seriesId },
      data: {
        title: data.title,
        reward: data.reward,
        freq: data.freq,
        weekdays: data.weekdays,
        monthDay: data.freq === "MONTHLY" ? (series.freq === "MONTHLY" ? series.monthDay : Number(today.slice(8, 10))) : null,
        // Той, чия черга була за розкладом, лишається точкою відліку; його прибрали — починаємо з початку.
        cursor: atCursor ? data.queue.indexOf(atCursor) : -1,
        ...(data.queue.includes(series.swapGiverId ?? "") && data.queue.includes(series.swapTakerId ?? "") ? {} : { swapGiverId: null, swapTakerId: null }),
      },
    });
    for (const membershipId of data.queue) if (!accepted.has(membershipId) && membershipId !== actor.id) await invite(tx, now, updated, actor, membershipId);
    await openFirst(tx, now, updated, actor.space.timezone);
  });
}

/** «Видалити» серію: нових справ не буде, відкрита скасовується, історія лишається. */
export async function archiveSeries(db: Db, now: Date, actor: Member, seriesId: string) {
  await db.$transaction(async (tx) => {
    const series = await lockSeries(tx, actor, seriesId);
    if (series.createdById !== actor.id || series.archivedAt) throw conflict();
    await tx.taskSeries.update({ where: { id: seriesId }, data: { archivedAt: now } });
    await tx.task.updateMany({ where: { seriesId, status: { in: ["OPEN", "ACCEPTED"] } }, data: { status: "CANCELLED", swapToId: null } });
  });
}

// ---------- Хід черги ----------

/**
 * Після «Зроблено»: наступний день — перший за розкладом після пізнішої з двох дат (коли треба і коли зробили),
 * наступна людина — наступна за чергою серед тих, хто погодився. Викликає `act` у тій самій транзакції, під замком справи.
 */
export async function advanceSeries(tx: Tx, now: Date, zone: string, done: Task) {
  if (!done.seriesId) return;
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "TaskSeries" WHERE "id" = ${done.seriesId}::uuid FOR UPDATE`;
  if (rows.length === 0) return;
  const series = await tx.taskSeries.findUniqueOrThrow({ where: { id: done.seriesId } });
  if (series.archivedAt) return;

  const due = done.dueDate ? dateFromDb(done.dueDate) : localDate(now, zone);
  const finished = localDate(now, zone);
  const date = nextAfter(ruleOf(series), due > finished ? due : finished);

  const queue = await queueOf(tx, series.id);
  if (queue.length === 0) {
    await createOccurrence(tx, now, series, date, null);
    return;
  }
  const regular = nextReady(queue, series.cursor, false);
  if (!regular) return;
  const { assigneeId, swapUsed } = assign(series, regular, queue);
  await tx.taskSeries.update({
    where: { id: series.id },
    data: { cursor: regular.position, ...(swapUsed ? { swapGiverId: null, swapTakerId: null } : {}) },
  });
  await createOccurrence(tx, now, series, date, assigneeId);
}

/**
 * «Повернути» одразу після «Зроблено». Можна, доки наступну справу ніхто не чіпав:
 * її прибираємо, а чергу й обмін повертаємо туди, де вони були.
 */
export async function undoDone(db: Db, _now: Date, actor: Member, taskId: string) {
  await db.$transaction(async (tx) => {
    if (!isUuid(taskId)) throw notFound();
    const found = await tx.task.findFirst({ where: { id: taskId, spaceId: actor.spaceId }, select: { seriesId: true } });
    if (!found?.seriesId) throw notFound();
    const series = await lockSeries(tx, actor, found.seriesId);
    const done = await tx.task.findUniqueOrThrow({ where: { id: taskId } });
    if (done.status !== "DONE" || done.assigneeId !== actor.id || done.rewardGivenAt || !done.completedAt) throw conflict();
    const queue = await queueOf(tx, series.id);
    const next = await openTaskOf(tx, series.id);
    const untouched =
      !!next && next.createdAt.getTime() === done.completedAt.getTime() && !next.swapToId && next.status === (queue.length ? "ACCEPTED" : "OPEN");
    if (!untouched) throw conflict();

    const regularNow = queue.find((m) => m.position === series.cursor);
    // Наступну справу віддали тому, хто колись віддав свій день: обмін тоді використали, повертаємо його.
    const swapBack = !series.swapGiverId && !!regularNow && !!next.assigneeId && next.assigneeId !== regularNow.membershipId;
    const previous = queue.length ? previousReady(queue, series.cursor) : null;
    await tx.task.delete({ where: { id: next.id } });
    await tx.taskSeries.update({
      where: { id: series.id },
      data: {
        ...(previous ? { cursor: previous.position } : {}),
        ...(swapBack ? { swapGiverId: next.assigneeId, swapTakerId: regularNow!.membershipId } : {}),
      },
    });
    await tx.task.update({ where: { id: done.id }, data: { status: "ACCEPTED", completedAt: null } });
  });
}

// ---------- Обмін днем ----------

async function lockOpen(tx: Tx, actor: Member, taskId: string) {
  if (!isUuid(taskId)) throw notFound();
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Task" WHERE "id" = ${taskId}::uuid AND "spaceId" = ${actor.spaceId}::uuid FOR UPDATE`;
  if (rows.length === 0) throw notFound();
  const task = await tx.task.findUniqueOrThrow({ where: { id: taskId } });
  if (!task.seriesId || task.status !== "ACCEPTED") throw conflict();
  const series = await tx.taskSeries.findUniqueOrThrow({ where: { id: task.seriesId } });
  return { task, series };
}

/** Хто й коли робить наступні рази, якщо всі встигатимуть: перший рядок — відкрита справа. */
function project(series: TaskSeries, queue: QueueMember[], open: Task, today: string, count: number) {
  const rows: { date: string; personId: string | null }[] = [];
  let date = open.dueDate ? dateFromDb(open.dueDate) : today;
  let swap = { giver: series.swapGiverId, taker: series.swapTakerId };
  let first = open.assigneeId;
  // Прохання помінятись показуємо так, ніби на нього вже погодились: так людина бачить, що саме пропонує.
  if (open.swapToId && open.assigneeId) {
    swap = { giver: open.assigneeId, taker: open.swapToId };
    first = open.swapToId;
  }
  rows.push({ date, personId: first });
  let cursor = series.cursor;
  for (let i = 1; i < count; i++) {
    date = nextAfter(ruleOf(series), date > today ? date : today);
    if (queue.length === 0) {
      rows.push({ date, personId: null });
      continue;
    }
    const regular = nextReady(queue, cursor, false);
    if (!regular) break;
    cursor = regular.position;
    const { assigneeId, swapUsed } = assign({ swapGiverId: swap.giver, swapTakerId: swap.taker }, regular, queue);
    if (swapUsed) swap = { giver: null, taker: null };
    rows.push({ date, personId: assigneeId });
  }
  return rows;
}

/** «Помінятись з Олею»: віддаю свій найближчий день тому, чий день наступний. Поки та не погодилась, справа моя. */
export async function askSwap(db: Db, now: Date, actor: Member, taskId: string) {
  await db.$transaction(async (tx) => {
    const { task, series } = await lockOpen(tx, actor, taskId);
    // Попередній обмін ще не відбувся до кінця: другий переписав би, хто кому винен день.
    if (task.assigneeId !== actor.id || task.swapToId || series.swapGiverId || series.archivedAt) throw conflict();
    const today = localDate(now, actor.space.timezone);
    const queue = await queueOf(tx, series.id);
    const [mine, theirs] = project(series, queue, task, today, 2);
    if (!theirs?.personId || theirs.personId === actor.id) throw conflict();
    await tx.task.update({ where: { id: task.id }, data: { swapToId: theirs.personId } });
    const name = await displayName(tx, actor.id);
    await notify(
      tx,
      now,
      theirs.personId,
      "task.swap",
      (day) => ({
        text: `${name} просить помінятись: ${series.title}\nТи робиш ${dayWhen(mine.date, day)}, ${name} — ${dayWhen(theirs.date, day)}`,
        open: `/chores/${series.id}?space=${series.spaceId}`,
        button: "Відкрити",
      }),
      `task.swap:${task.id}:${now.getTime()}`,
    );
  });
}

/** Відповідь на прохання помінятись. Так: справа переходить, а свій найближчий хід віддасть той, хто просив. */
export async function answerSwap(db: Db, now: Date, actor: Member, taskId: string, agree: boolean) {
  await db.$transaction(async (tx) => {
    const { task, series } = await lockOpen(tx, actor, taskId);
    if (task.swapToId !== actor.id || !task.assigneeId) throw conflict();
    const giver = task.assigneeId;
    if (agree) {
      await tx.task.update({ where: { id: task.id }, data: { assigneeId: actor.id, swapToId: null, reward: actor.id === series.createdById ? null : series.reward } });
      await tx.taskSeries.update({ where: { id: series.id }, data: { swapGiverId: giver, swapTakerId: actor.id } });
    } else {
      await tx.task.update({ where: { id: task.id }, data: { swapToId: null } });
    }
    const name = await displayName(tx, actor.id);
    await notify(
      tx,
      now,
      giver,
      "task.swapAnswer",
      { text: agree ? `${name} погоджується помінятись: ${series.title}` : `${name} не може помінятись: ${series.title}`, open: `/chores/${series.id}?space=${series.spaceId}`, button: "Відкрити" },
      `task.swapAnswer:${task.id}:${now.getTime()}`,
    );
  });
}

/** «Не мінятись, зроблю сам»: прохання знімаємо, поки на нього не відповіли. */
export async function cancelSwap(db: Db, _now: Date, actor: Member, taskId: string) {
  await db.$transaction(async (tx) => {
    const { task } = await lockOpen(tx, actor, taskId);
    if (task.assigneeId !== actor.id || !task.swapToId) throw conflict();
    await tx.task.update({ where: { id: task.id }, data: { swapToId: null } });
  });
}

/**
 * Людина виходить із халабуди. Обмін, де вона одна зі сторін, скасовується: день, який вона взяла,
 * повертається тому, хто його віддав. Її відкрита справа з черги переходить наступному, а не в «Хто зробить?».
 */
export async function seriesMoveOut(tx: Tx, spaceId: string, memberId: string) {
  const swaps = await tx.taskSeries.findMany({ where: { spaceId, OR: [{ swapGiverId: memberId }, { swapTakerId: memberId }] } });
  for (const series of swaps) {
    await tx.taskSeries.update({ where: { id: series.id }, data: { swapGiverId: null, swapTakerId: null } });
    if (series.swapTakerId === memberId && series.swapGiverId) {
      await tx.task.updateMany({
        where: { seriesId: series.id, assigneeId: memberId, status: "ACCEPTED" },
        data: { assigneeId: series.swapGiverId, reward: series.swapGiverId === series.createdById ? null : series.reward },
      });
    }
  }
  const open = await tx.task.findMany({ where: { spaceId, assigneeId: memberId, seriesId: { not: null }, status: { in: ["OPEN", "ACCEPTED"] } } });
  for (const task of open) {
    const series = await tx.taskSeries.findUniqueOrThrow({ where: { id: task.seriesId! } });
    const queue = (await queueOf(tx, series.id)).map((m) => (m.membershipId === memberId ? { ...m, ready: false } : m));
    const regular = nextReady(queue, series.cursor, false);
    if (regular && regular.membershipId !== memberId) {
      await tx.taskSeries.update({ where: { id: series.id }, data: { cursor: regular.position } });
      await tx.task.update({
        where: { id: task.id },
        data: { assigneeId: regular.membershipId, swapToId: null, reward: regular.membershipId === series.createdById ? null : series.reward },
      });
    } else {
      await tx.task.update({ where: { id: task.id }, data: { assigneeId: null, status: "OPEN", swapToId: null } });
    }
  }
}

export type QueueAction = "askSwap" | "agreeSwap" | "declineSwap" | "cancelSwap" | "undo";

/** Дії з екрана черги над однією справою. */
export async function queueAct(db: Db, now: Date, actor: Member, taskId: string, action: QueueAction) {
  if (action === "askSwap") return askSwap(db, now, actor, taskId);
  if (action === "agreeSwap") return answerSwap(db, now, actor, taskId, true);
  if (action === "declineSwap") return answerSwap(db, now, actor, taskId, false);
  if (action === "cancelSwap") return cancelSwap(db, now, actor, taskId);
  return undoDone(db, now, actor, taskId);
}

// ---------- Що показуємо ----------

function person(m: { id: string; plaid: Plaid | null; user: { displayName: string } }): Person {
  return { id: m.id, name: m.user.displayName, plaid: m.plaid };
}

/** Екран справи з черги: хто зараз, хто далі, як часто, останні рази. */
export async function seriesView(db: Db, now: Date, actor: Member, seriesId: string) {
  const series = await findSeries(db, actor, seriesId);
  const today = localDate(now, actor.space.timezone);
  const people = await db.membership.findMany({ where: { spaceId: actor.spaceId }, include: { user: { select: { displayName: true } } } });
  const who = new Map(people.map((m) => [m.id, person(m)]));
  const left = new Set(people.filter((m) => m.leftAt).map((m) => m.id));
  const members = await db.taskSeriesMember.findMany({ where: { seriesId }, orderBy: { position: "asc" } });
  const queue = await queueOf(db, seriesId);
  const open = await openTaskOf(db, seriesId);
  const history = await db.task.findMany({
    where: { seriesId, status: "DONE" },
    orderBy: { completedAt: "desc" },
    take: HISTORY,
  });
  const last = history[0];
  // Щойно зробив сам: екран показує «Готово» і «Повернути», доки наступну справу ніхто не чіпав.
  const undoable =
    !!last?.completedAt &&
    last.assigneeId === actor.id &&
    !last.rewardGivenAt &&
    !!open &&
    !open.swapToId &&
    open.createdAt.getTime() === last.completedAt.getTime() &&
    open.status === (queue.length ? "ACCEPTED" : "OPEN");

  return {
    today,
    id: series.id,
    title: series.title,
    reward: series.reward,
    schedule: scheduleText(ruleOf(series)),
    freq: series.freq,
    weekdays: series.weekdays,
    archived: !!series.archivedAt,
    // Обмін уже йде: другий, доки цей не відбувся, сервер не прийме.
    swapping: !!series.swapGiverId,
    author: who.get(series.createdById)!,
    // Хто вийшов, з черги випадає; в історії лишається.
    members: members.filter((m) => !left.has(m.membershipId)).map((m) => ({ person: who.get(m.membershipId)!, accepted: !!m.acceptedAt })),
    invited: members.some((m) => m.membershipId === actor.id && !m.acceptedAt),
    open: open && {
      id: open.id,
      dueDate: open.dueDate ? dateFromDb(open.dueDate) : null,
      assignee: open.assigneeId ? who.get(open.assigneeId)! : null,
      swapTo: open.swapToId ? who.get(open.swapToId)! : null,
      status: open.status,
    },
    upcoming: open
      ? project(series, queue, open, today, AHEAD).map((r) => ({ date: r.date, label: queueDay(r.date, today), person: r.personId ? who.get(r.personId)! : null }))
      : [],
    history: history.map((t) => ({ person: t.assigneeId ? who.get(t.assigneeId)! : null, date: pastDay(localDate(t.completedAt!, actor.space.timezone)) })),
    justDone: undoable ? { taskId: last.id, date: last.dueDate ? dateFromDb(last.dueDate) : today } : null,
  };
}

/** Для «Дому»: запрошення в черги, які чекають моєї згоди. */
export async function queueInvites(db: Db, actor: Member) {
  const rows = await db.taskSeriesMember.findMany({
    where: { membershipId: actor.id, acceptedAt: null, series: { archivedAt: null } },
    include: { series: { include: { createdBy: { include: { user: { select: { displayName: true } } } } } } },
  });
  return rows.map((r) => ({
    seriesId: r.seriesId,
    title: r.series.title,
    schedule: scheduleText(ruleOf(r.series)),
    reward: r.series.reward,
    author: person(r.series.createdBy),
  }));
}

/** Для «Дому»: хто і з якою справою просить мене помінятись, і які дні міняємо. */
export async function swapAsks(db: Db, now: Date, actor: Member) {
  const tasks = await db.task.findMany({
    where: { spaceId: actor.spaceId, swapToId: actor.id, status: "ACCEPTED", seriesId: { not: null } },
    include: { assignee: { include: { user: { select: { displayName: true } } } }, series: true },
  });
  const today = localDate(now, actor.space.timezone);
  const result = [];
  for (const task of tasks) {
    if (!task.series || !task.assignee) continue;
    const queue = await queueOf(db, task.series.id);
    const [mine, theirs] = project(task.series, queue, task, today, 2);
    result.push({
      taskId: task.id,
      seriesId: task.series.id,
      title: task.title,
      from: person(task.assignee),
      // Я беру його день, а він мій.
      take: queueDay(mine.date, today),
      give: theirs ? queueDay(theirs.date, today) : null,
    });
  }
  return result;
}

/** Хто й коли наступний після щойно закритої справи: «наступна Оля, у пʼятницю». */
export async function nextAfterDone(db: Db, now: Date, actor: Member, seriesIds: string[]) {
  if (seriesIds.length === 0) return new Map<string, { id: string | null; name: string; when: string }>();
  const open = await db.task.findMany({
    where: { seriesId: { in: seriesIds }, status: { in: ["OPEN", "ACCEPTED"] } },
    include: { assignee: { include: { user: { select: { displayName: true } } } } },
  });
  const today = localDate(now, actor.space.timezone);
  return new Map(
    open.map((t) => [
      t.seriesId!,
      { id: t.assigneeId, name: t.assignee?.user.displayName ?? "", when: t.dueDate ? dayWhen(dateFromDb(t.dueDate), today) : "" },
    ]),
  );
}
