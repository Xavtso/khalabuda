import type { Plaid, Prisma, Task, TaskStatus } from "@/generated/prisma/client";
import type { Db } from "@/server/db";
import { conflict, invalid, isUniqueViolation, notFound } from "./errors";
import { isUuid, type Member } from "./members";
import { notify, type NoticeType } from "./notifications";
import { advanceSeries, nextAfterDone, queueInvites, swapAsks } from "./series";
import { DAY_MS, dateFromDb, dateToDb, dayWhen, isDate, localDate, localTime, zonedInstant } from "./time";

type Tx = Prisma.TransactionClient;

export const TITLE_MAX = 120;
export const REWARD_MAX = 60;

// Справа ще жива: її можна скасувати, а в серії така може бути лише одна (constraints.sql).
const UNFINISHED: TaskStatus[] = ["OPEN", "REQUESTED", "COUNTERED", "ACCEPTED", "SUBMITTED"];
// Після «Зроблено» умов уже не міняють, а відмову не переписують у нову просьбу.
const EDITABLE: TaskStatus[] = ["OPEN", "REQUESTED", "COUNTERED", "ACCEPTED"];

export interface TaskInput {
  title: string;
  dueDate: string | null;
  /** null — «Будь-хто»: справа йде в «Хто зробить?». */
  assigneeId: string | null;
  reward: string | null;
  /** Просьба «приготуй» з екрана рецепта. */
  recipeId?: string | null;
}

/** Умови торгу: нова нагорода або інший день. */
export interface Terms {
  reward: string | null;
  due: string | null;
}

export type TaskAction =
  | "take" // Беру
  | "accept" // Домовились
  | "counter" // Торгуватись
  | "acceptTerms" // Прийняти умови
  | "propose" // Запропонувати своє
  | "decline" // Не можу
  | "done" // Зроблено
  | "confirm" // Підтвердити
  | "reject" // Ще не зроблено
  | "cancel" // Скасувати
  | "rewardGiven"; // Отримав / Віддав

type Who = "author" | "assignee" | "anyone";

// Таблиця 4.2. Усього, чого тут немає, не буває: 409 і нічого не міняється.
const RULES: Record<TaskAction, { from: TaskStatus[]; who: Who[] }> = {
  take: { from: ["OPEN"], who: ["anyone"] },
  accept: { from: ["REQUESTED"], who: ["assignee"] },
  counter: { from: ["REQUESTED"], who: ["assignee"] },
  decline: { from: ["REQUESTED"], who: ["assignee"] },
  acceptTerms: { from: ["COUNTERED"], who: ["author"] },
  propose: { from: ["COUNTERED"], who: ["author"] },
  done: { from: ["ACCEPTED"], who: ["assignee"] },
  confirm: { from: ["SUBMITTED"], who: ["author"] },
  reject: { from: ["SUBMITTED"], who: ["author"] },
  cancel: { from: UNFINISHED, who: ["author"] },
  rewardGiven: { from: ["DONE"], who: ["author", "assignee"] },
};

function cleanText(value: string | null | undefined, max: number): string | null {
  const text = (value ?? "").trim();
  if (!text) return null;
  if (text.length > max) throw invalid();
  return text;
}

function cleanDate(value: string | null | undefined): string | null {
  if (value == null || value === "") return null;
  if (!isDate(value)) throw invalid();
  return value;
}

function clean(input: TaskInput): TaskInput {
  const title = cleanText(input.title, TITLE_MAX);
  if (!title) throw invalid();
  if (input.recipeId && !isUuid(input.recipeId)) throw invalid();
  return {
    title,
    dueDate: cleanDate(input.dueDate),
    assigneeId: input.assigneeId,
    reward: cleanText(input.reward, REWARD_MAX),
    recipeId: input.recipeId || null,
  };
}

async function checkAssignee(tx: Tx, actor: Member, assigneeId: string | null) {
  if (assigneeId === null) return;
  if (!isUuid(assigneeId)) throw invalid();
  const found = await tx.membership.findFirst({ where: { id: assigneeId, spaceId: actor.spaceId, leftAt: null }, select: { id: true } });
  if (!found) throw invalid();
}

/** «Додати собі», «Попросити», «Показати всім». */
function statusFor(actor: Member, assigneeId: string | null): TaskStatus {
  if (assigneeId === null) return "OPEN";
  return assigneeId === actor.id ? "ACCEPTED" : "REQUESTED";
}

/** Справа цієї халабуди. Чуже й неіснуюче: однакова 404. */
export async function findTask(db: Db | Tx, actor: Member, taskId: string): Promise<Task> {
  if (!isUuid(taskId)) throw notFound();
  const task = await db.task.findFirst({ where: { id: taskId, spaceId: actor.spaceId } });
  if (!task) throw notFound();
  return task;
}

// Двоє натискають «Підтвердити» одночасно: другий чекає на замку, бачить DONE і дістає 409.
async function lockTask(tx: Tx, actor: Member, taskId: string): Promise<Task> {
  if (!isUuid(taskId)) throw notFound();
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Task" WHERE "id" = ${taskId}::uuid AND "spaceId" = ${actor.spaceId}::uuid FOR UPDATE`;
  if (rows.length === 0) throw notFound();
  return tx.task.findUniqueOrThrow({ where: { id: taskId } });
}

// ---------- Створення й редагування ----------

/** Нова справа. id дає клієнт: повтор того самого запиту повертає вже створене. */
export async function createTask(db: Db, now: Date, actor: Member, input: TaskInput & { id: string }) {
  if (!isUuid(input.id)) throw invalid();
  const data = clean(input);
  const again = async () => {
    const existing = await db.task.findUnique({ where: { id: input.id } });
    if (existing && existing.createdById === actor.id && existing.spaceId === actor.spaceId) return existing;
    throw conflict();
  };
  if (await db.task.findUnique({ where: { id: input.id }, select: { id: true } })) return again();

  try {
    return await db.$transaction(async (tx) => {
      await checkAssignee(tx, actor, data.assigneeId);
      if (data.recipeId) {
        const recipe = await tx.recipe.findFirst({ where: { id: data.recipeId, spaceId: actor.spaceId, archivedAt: null }, select: { id: true } });
        if (!recipe) throw invalid();
      }
      const status = statusFor(actor, data.assigneeId);
      const task = await tx.task.create({
        data: {
          id: input.id,
          spaceId: actor.spaceId,
          createdById: actor.id,
          assigneeId: data.assigneeId,
          title: data.title,
          status,
          // Собі ніхто не винен.
          reward: data.assigneeId === actor.id ? null : data.reward,
          dueDate: data.dueDate ? dateToDb(data.dueDate) : null,
          recipeId: data.recipeId,
        },
      });
      if (status === "REQUESTED") await tell(tx, now, task, "task.request", task.assigneeId);
      return task;
    });
  } catch (error) {
    if (isUniqueViolation(error)) return again();
    throw error;
  }
}

/**
 * Редагує автор, доки справу не зроблено. Змінились виконавець, нагорода чи день:
 * людині треба погодитись знову, тож просьба повертається в REQUESTED.
 */
export async function editTask(db: Db, now: Date, actor: Member, taskId: string, input: TaskInput) {
  const data = clean(input);
  return db.$transaction(async (tx) => {
    const task = await lockTask(tx, actor, taskId);
    // Справу з черги міняють через серію: інакше день і людина розійдуться з розкладом.
    if (task.createdById !== actor.id || !EDITABLE.includes(task.status) || task.seriesId) throw conflict();
    await checkAssignee(tx, actor, data.assigneeId);

    const reward = data.assigneeId === actor.id ? null : data.reward;
    const sameDay = (task.dueDate ? dateFromDb(task.dueDate) : null) === data.dueDate;
    const sameTerms = task.assigneeId === data.assigneeId && task.reward === reward && sameDay;
    const status = sameTerms ? task.status : statusFor(actor, data.assigneeId);

    const updated = await tx.task.update({
      where: { id: task.id },
      data: {
        title: data.title,
        assigneeId: data.assigneeId,
        reward,
        status,
        dueDate: data.dueDate ? dateToDb(data.dueDate) : null,
        ...(sameDay ? {} : { dueAt: null }),
        ...(sameTerms ? {} : { counterReward: null, counterDue: null }),
      },
    });
    if (!sameTerms && status === "REQUESTED") await tell(tx, now, updated, "task.request", updated.assigneeId);
    return updated;
  });
}

// ---------- Переходи ----------

/** Один крок із таблиці 4.2. Не та людина чи не той стан: 409, у базі нічого не змінилось. */
export async function act(db: Db, now: Date, actor: Member, taskId: string, action: TaskAction, terms?: Terms) {
  return db.$transaction(async (tx) => {
    const task = await lockTask(tx, actor, taskId);
    const rule = RULES[action];
    const role: Who[] = ["anyone"];
    if (task.createdById === actor.id) role.push("author");
    if (task.assigneeId === actor.id) role.push("assignee");
    if (!rule.from.includes(task.status) || !rule.who.some((w) => role.includes(w))) throw conflict();
    // Справу з черги не скасовують окремо: тоді черга стала б. Прибирають усю серію.
    if (task.seriesId && action === "cancel") throw conflict();

    const update = (data: Prisma.TaskUpdateInput) => tx.task.update({ where: { id: task.id }, data });
    const zone = actor.space.timezone;

    switch (action) {
      case "take": {
        const taken = await update({ status: "ACCEPTED", assignee: { connect: { id: actor.id } } });
        if (task.createdById !== actor.id) await tell(tx, now, taken, "task.agreed", task.createdById);
        return taken;
      }
      case "accept": {
        const accepted = await update({ status: "ACCEPTED" });
        await tell(tx, now, accepted, "task.agreed", task.createdById);
        return accepted;
      }
      case "counter": {
        const reward = cleanText(terms?.reward, REWARD_MAX);
        const due = cleanDate(terms?.due);
        const newReward = reward && reward !== task.reward ? reward : null;
        const newDue = due && due !== (task.dueDate ? dateFromDb(task.dueDate) : null) ? due : null;
        // Торг без нових умов — це просто «Домовились».
        if (!newReward && !newDue) throw invalid();
        const countered = await update({ status: "COUNTERED", counterReward: newReward, counterDue: newDue ? dateToDb(newDue) : null });
        await tell(tx, now, countered, "task.counter", task.createdById);
        return countered;
      }
      case "acceptTerms": {
        const due = task.counterDue ?? task.dueDate;
        const agreed = await update({
          status: "ACCEPTED",
          reward: task.counterReward ?? task.reward,
          dueDate: due,
          // Година лишається тією ж, змінюється лише день.
          dueAt: task.counterDue && task.dueAt ? zonedInstant(dateFromDb(task.counterDue), localTime(task.dueAt, zone), zone) : task.dueAt,
          counterReward: null,
          counterDue: null,
        });
        await tell(tx, now, agreed, "task.agreed", task.assigneeId);
        return agreed;
      }
      case "propose": {
        const due = cleanDate(terms?.due);
        const proposed = await update({
          status: "REQUESTED",
          reward: cleanText(terms?.reward, REWARD_MAX),
          ...(due ? { dueDate: dateToDb(due) } : {}),
          ...(due && due !== (task.dueDate ? dateFromDb(task.dueDate) : null) ? { dueAt: null } : {}),
          counterReward: null,
          counterDue: null,
        });
        await tell(tx, now, proposed, "task.request", task.assigneeId);
        return proposed;
      }
      case "decline":
        return update({ status: "DECLINED" });
      case "done": {
        // Серії не потребують підтвердження: справа закрита, наступна вже в черзі (4.2).
        if (task.seriesId) {
          // Прохання помінятись, на яке не встигли відповісти, зникає разом зі справою.
          const done = await tx.task.update({ where: { id: task.id }, data: { status: "DONE", completedAt: now, swapToId: null } });
          await advanceSeries(tx, now, zone, done);
          return done;
        }
        // Нагорода від іншої людини: хай та підтвердить. Своє закриваємо одразу.
        const owed = !!task.reward && task.createdById !== task.assigneeId;
        const done = await update({ status: owed ? "SUBMITTED" : "DONE", completedAt: now });
        if (owed) await tell(tx, now, done, "task.confirm", task.createdById);
        return done;
      }
      case "confirm":
        return update({ status: "DONE" });
      case "reject":
        return update({ status: "ACCEPTED", completedAt: null });
      case "cancel":
        return update({ status: "CANCELLED", counterReward: null, counterDue: null });
      case "rewardGiven": {
        if (!task.reward || task.rewardGivenAt || task.createdById === task.assigneeId) throw conflict();
        return update({ rewardGivenAt: now });
      }
    }
  });
}

// ---------- Сповіщення ----------

async function nameOf(tx: Tx, membershipId: string | null): Promise<string> {
  if (!membershipId) return "";
  const member = await tx.membership.findUnique({ where: { id: membershipId }, include: { user: { select: { displayName: true } } } });
  return member?.user.displayName ?? "";
}

/** Повідомлення другій стороні просьби з кнопкою, що відкриває саме її. */
async function tell(tx: Tx, now: Date, task: Task, type: Exclude<NoticeType, "digest">, to: string | null) {
  if (!to) return;
  const [author, assignee] = [await nameOf(tx, task.createdById), await nameOf(tx, task.assigneeId)];
  const lines = (...rows: (string | null | false)[]) => rows.filter(Boolean).join("\n");

  const text = (today: string) => {
    const when = (date: Date | null) => (date ? dayWhen(dateFromDb(date), today) : null);
    if (type === "task.request") {
      const day = when(task.dueDate);
      return lines(`${author} просить: ${task.title}`, task.reward && `Нагорода: ${task.reward}`, day && `Коли: ${day}`);
    }
    if (type === "task.counter") {
      const day = when(task.counterDue);
      return lines(`${assignee} пропонує інші умови: ${task.title}`, task.counterReward && `Нагорода: ${task.counterReward}`, day && `Коли: ${day}`);
    }
    if (type === "task.agreed") {
      // Автору важливо, хто робить; виконавцю — на чому зійшлись.
      if (to === task.createdById) return lines(`Домовились: ${task.title}`, `Робить ${assignee}`);
      const day = when(task.dueDate);
      return lines(`Домовились: ${task.title}`, task.reward && `Нагорода: ${task.reward}`, day && `Коли: ${day}`);
    }
    return lines(`${assignee} каже, що готово: ${task.title}`, "Глянь і підтверди");
  };

  await notify(
    tx,
    now,
    to,
    type,
    (today) => ({ text: text(today), open: `/tasks/${task.id}?space=${task.spaceId}`, button: "Відкрити" }),
    `${type}:${task.id}:${now.getTime()}`,
  );
}

// ---------- Що бачить людина ----------

export interface Person {
  id: string;
  name: string;
  /** null у того, хто вийшов: клітинку він звільнив. */
  plaid: Plaid | null;
}

export interface TaskView {
  id: string;
  title: string;
  note: string | null;
  status: TaskStatus;
  reward: string | null;
  counterReward: string | null;
  counterDue: string | null;
  dueDate: string | null;
  /** «19:00», коли в справи є година. */
  dueTime: string | null;
  completedAt: string | null;
  rewardGivenAt: string | null;
  author: Person;
  assignee: Person | null;
  /** Справа з черги: рядок веде на екран черги. */
  seriesId: string | null;
}

const withPeople = {
  createdBy: { include: { user: { select: { displayName: true } } } },
  assignee: { include: { user: { select: { displayName: true } } } },
} satisfies Prisma.TaskInclude;

type TaskWithPeople = Prisma.TaskGetPayload<{ include: typeof withPeople }>;

function person(m: { id: string; plaid: Plaid | null; user: { displayName: string } }): Person {
  return { id: m.id, name: m.user.displayName, plaid: m.plaid };
}

function view(task: TaskWithPeople, zone: string): TaskView {
  return {
    id: task.id,
    title: task.title,
    note: task.note,
    status: task.status,
    reward: task.reward,
    counterReward: task.counterReward,
    counterDue: task.counterDue ? dateFromDb(task.counterDue) : null,
    dueDate: task.dueDate ? dateFromDb(task.dueDate) : null,
    dueTime: task.dueAt ? localTime(task.dueAt, zone) : null,
    completedAt: task.completedAt?.toISOString() ?? null,
    rewardGivenAt: task.rewardGivenAt?.toISOString() ?? null,
    author: person(task.createdBy),
    assignee: task.assignee ? person(task.assignee) : null,
    seriesId: task.seriesId,
  };
}

export async function getTask(db: Db, now: Date, actor: Member, taskId: string) {
  await findTask(db, actor, taskId);
  const task = await db.task.findUniqueOrThrow({ where: { id: taskId }, include: withPeople });
  return { today: localDate(now, actor.space.timezone), task: view(task, actor.space.timezone) };
}

// Нова халабуда ще не має своєї історії: підказки з макета, доки не зʼявляться власні.
const STARTER_TITLES = ["Винести сміття", "Помити посуд", "Полити квіти", "Погуляти з псом"];
const STARTER_REWARDS = ["цьом", "100 грн", "кава", "стусан"];
const SUGGEST_DAYS = 90;

async function frequent(db: Db, spaceId: string, now: Date, field: "title" | "reward"): Promise<string[]> {
  const since = new Date(now.getTime() - SUGGEST_DAYS * DAY_MS);
  const rows = await db.task.groupBy({
    by: [field],
    where: { spaceId, createdAt: { gte: since }, ...(field === "reward" ? { reward: { not: null } } : {}) },
    _count: { _all: true },
    orderBy: { _count: { id: "desc" } },
    take: 4,
  });
  return rows.map((r) => r[field]).filter((v): v is string => !!v);
}

/**
 * «Дім»: що чекає твоєї відповіді, твої справи, твої просьби до інших і «Хто зробить?».
 * Просьби між двома іншими людьми сюди не потрапляють.
 */
export async function homeTasks(db: Db, now: Date, actor: Member) {
  const zone = actor.space.timezone;
  const today = localDate(now, zone);
  const dayStart = zonedInstant(today, "00:00", zone);
  const me = actor.id;

  const tasks = await db.task.findMany({
    where: {
      spaceId: actor.spaceId,
      OR: [
        { status: "OPEN" },
        { assigneeId: me, status: { in: ["REQUESTED", "COUNTERED", "ACCEPTED", "SUBMITTED"] } },
        { assigneeId: me, status: "DONE", completedAt: { gte: dayStart } },
        // Справи з черги, які я завів для інших, не мої просьби: їх видно на екрані черги.
        { createdById: me, assigneeId: { not: me }, seriesId: null, status: { in: ["REQUESTED", "COUNTERED", "ACCEPTED", "SUBMITTED"] } },
        // Відмову автор бачить добу: досить, щоб помітити, і список не захаращується.
        { createdById: me, assigneeId: { not: me }, status: "DECLINED", updatedAt: { gte: new Date(now.getTime() - DAY_MS) } },
      ],
    },
    include: withPeople,
    orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
  });

  const views = tasks.map((t) => view(t, zone));
  // Після торгу справа лишається у виконавця перед очима, доки автор не відповість.
  const mineToDo = (t: TaskView) => t.assignee?.id === me && ["COUNTERED", "ACCEPTED", "SUBMITTED", "DONE"].includes(t.status);
  const asks = views.filter(
    (t) =>
      (t.assignee?.id === me && t.author.id !== me && t.status === "REQUESTED") ||
      (t.author.id === me && t.assignee?.id !== me && (t.status === "COUNTERED" || t.status === "SUBMITTED")),
  );

  const [titles, rewards] = await Promise.all([frequent(db, actor.spaceId, now, "title"), frequent(db, actor.spaceId, now, "reward")]);
  const finished = views.filter((t) => t.seriesId && t.status === "DONE" && t.assignee?.id === me).map((t) => t.seriesId!);
  const next = await nextAfterDone(db, now, actor, finished);

  return {
    today,
    asks,
    // Згода на чергу й прохання помінятись: картки зверху, як просьби.
    invites: await queueInvites(db, actor),
    swaps: await swapAsks(db, now, actor),
    /** Після «Зроблено» в рядку справи з черги: «наступна Оля, у пʼятницю». */
    queueNext: Object.fromEntries(next),
    mine: views.filter((t) => mineToDo(t) && (!t.dueDate || t.dueDate <= today)),
    later: views.filter((t) => mineToDo(t) && !!t.dueDate && t.dueDate > today),
    requests: views.filter(
      (t) => t.author.id === me && !!t.assignee && t.assignee.id !== me && ["REQUESTED", "ACCEPTED", "DECLINED"].includes(t.status),
    ),
    open: views.filter((t) => t.status === "OPEN"),
    suggestions: {
      titles: titles.length ? titles : STARTER_TITLES,
      rewards: rewards.length ? rewards : STARTER_REWARDS,
    },
  };
}

/** Квитки «Тобі винні» й «Ти винен»: зроблене з нагородою, яку ще не віддали. */
export async function rewards(db: Db, _now: Date, actor: Member) {
  const owed = await db.task.findMany({
    where: {
      spaceId: actor.spaceId,
      status: "DONE",
      reward: { not: null },
      rewardGivenAt: null,
      OR: [{ assigneeId: actor.id }, { createdById: actor.id }],
    },
    include: withPeople,
    orderBy: { completedAt: "asc" },
  });
  const ticket = (t: TaskWithPeople, other: Person) => ({ taskId: t.id, reward: t.reward!, title: t.title, person: other });
  return {
    owedToMe: owed.filter((t) => t.assigneeId === actor.id && t.createdById !== actor.id).map((t) => ticket(t, person(t.createdBy))),
    iOwe: owed.filter((t) => t.createdById === actor.id && t.assigneeId && t.assigneeId !== actor.id).map((t) => ticket(t, person(t.assignee!))),
  };
}
