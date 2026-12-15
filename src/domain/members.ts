import type { MemberRole, Plaid, Prisma } from "@/generated/prisma/client";
import type { Db } from "@/server/db";
import { conflict, forbidden, invalid, isUniqueViolation, notFound } from "./errors";
import { seriesMoveOut } from "./series";

type Tx = Prisma.TransactionClient;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: string) => UUID.test(value);

export const PLAIDS: Plaid[] = ["RED", "BLUE", "GREEN", "AMBER", "TEAL", "PLUM"];

// Просьба, яку ще не закрили: її виконавця можна зняти, і вона повернеться в «Хто зробить?».
const UNFINISHED = ["REQUESTED", "COUNTERED", "ACCEPTED", "SUBMITTED"] as const;

/**
 * Межа халабуди: людина мусить жити в ній зараз. Неіснуюча, чужа, видалена халабуда
 * чи кривий id дають ту саму 404, щоб не можна було дізнатись, що щось існує.
 */
export async function findMembership(db: Db, userId: string, spaceId: string) {
  if (!isUuid(spaceId)) throw notFound();
  const membership = await db.membership.findFirst({
    where: { spaceId, userId, leftAt: null, space: { deletedAt: null } },
    include: { space: true },
  });
  if (!membership) throw notFound();
  return membership;
}

/** Мешканець, від імені якого діють у халабуді. */
export type Member = Awaited<ReturnType<typeof findMembership>>;

/** Халабуди, де людина живе зараз. Остання, куди зайшла, перша: туди й відкриваємо застосунок. */
export function listMemberships(db: Db, userId: string) {
  return db.membership.findMany({
    where: { userId, leftAt: null, space: { deletedAt: null } },
    include: { space: true },
    orderBy: { joinedAt: "desc" },
  });
}

/**
 * Бот знає лише Telegram id. Діємо в тій халабуді, куди людина заходила останньою: туди ж відкривається
 * застосунок, тож кнопка з бота веде в ту саму халабуду. Ніде не живе — null.
 */
export async function botMember(db: Db, telegramId: string): Promise<Member | null> {
  const identity = await db.authIdentity.findUnique({ where: { provider_providerUserId: { provider: "TELEGRAM", providerUserId: telegramId } } });
  if (!identity) return null;
  const [latest] = await listMemberships(db, identity.userId);
  return latest ?? null;
}

/** Хто живе в халабуді, у порядку приходу: так само стоять клаптики на канопі. */
export function listMembers(db: Db | Tx, spaceId: string) {
  return db.membership.findMany({
    where: { spaceId, leftAt: null },
    include: { user: { select: { displayName: true } } },
    orderBy: { joinedAt: "asc" },
  });
}

export function freePlaids(members: { plaid: Plaid | null }[]): Plaid[] {
  const taken = new Set(members.map((m) => m.plaid));
  return PLAIDS.filter((plaid) => !taken.has(plaid));
}

/** Своя клітинка. Зайнята кимось іншим: 409. */
export async function changePlaid(db: Db, _now: Date, actor: Member, plaid: Plaid) {
  try {
    await db.membership.update({ where: { id: actor.id }, data: { plaid } });
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict();
    throw error;
  }
}

/** Дитина не міняє ролей. Роль того, хто поставив халабуду, і свою власну не міняємо. */
export async function setRole(db: Db, _now: Date, actor: Member, memberId: string, role: Exclude<MemberRole, "OWNER">) {
  if (actor.role === "CHILD") throw forbidden();
  const target = await findHousemate(db, actor, memberId);
  if (target.id === actor.id || target.role === "OWNER") throw conflict();
  await db.membership.update({ where: { id: target.id }, data: { role } });
}

/** Сам іде з халабуди. */
export async function leaveSpace(db: Db, now: Date, actor: Member) {
  await db.$transaction((tx) => moveOut(tx, now, actor.spaceId, actor.id));
}

/** Прибрати іншого. Дитина не може; себе прибирають через leaveSpace. */
export async function removeMember(db: Db, now: Date, actor: Member, memberId: string) {
  if (actor.role === "CHILD") throw forbidden();
  const target = await findHousemate(db, actor, memberId);
  if (target.id === actor.id) throw invalid();
  await db.$transaction((tx) => moveOut(tx, now, actor.spaceId, target.id));
}

/** Людина з тієї ж халабуди. Чужа й неіснуюча: однакова 404. */
export async function findHousemate(db: Db, actor: Member, memberId: string) {
  if (!isUuid(memberId)) throw notFound();
  const target = await db.membership.findFirst({ where: { id: memberId, spaceId: actor.spaceId, leftAt: null } });
  if (!target) throw notFound();
  return target;
}

/**
 * Вихід із халабуди (4.1): доступ зникає, клітинка звільняється, відкриті просьби повертаються
 * в «Хто зробить?». Виконане лишається за ним в історії: записів не чіпаємо.
 */
async function moveOut(tx: Tx, now: Date, spaceId: string, memberId: string) {
  // Двоє останніх виходять одночасно: без замка кожен побачив би іншого й халабуда не закрилась би.
  await tx.$queryRaw`SELECT 1 FROM "Space" WHERE "id" = ${spaceId}::uuid FOR UPDATE`;

  const member = await tx.membership.findFirst({ where: { id: memberId, spaceId, leftAt: null } });
  if (!member) throw notFound();
  await tx.membership.update({ where: { id: memberId }, data: { leftAt: now, plaid: null } });

  // Черга не зупиняється через того, хто пішов: його день переходить наступному.
  await seriesMoveOut(tx, spaceId, memberId);
  await tx.task.updateMany({
    where: { spaceId, assigneeId: memberId, createdById: { not: memberId }, seriesId: null, status: { in: [...UNFINISHED] } },
    data: { assigneeId: null, status: "OPEN", counterReward: null, counterDue: null },
  });
  await tx.task.updateMany({ where: { spaceId, swapToId: memberId }, data: { swapToId: null } });

  if (member.role === "OWNER") {
    const owners = await tx.membership.count({ where: { spaceId, leftAt: null, role: "OWNER" } });
    if (owners === 0) {
      const heir = await tx.membership.findFirst({
        where: { spaceId, leftAt: null, role: "ADULT" },
        orderBy: { joinedAt: "asc" },
      });
      if (heir) await tx.membership.update({ where: { id: heir.id }, data: { role: "OWNER" } });
    }
  }

  const remaining = await tx.membership.count({ where: { spaceId, leftAt: null } });
  if (remaining === 0) await tx.space.update({ where: { id: spaceId }, data: { deletedAt: now } });
}
