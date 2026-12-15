import type { Plaid } from "@/generated/prisma/client";
import type { Db } from "@/server/db";
import { DomainError, forbidden, isUniqueViolation, conflict, notFound } from "./errors";
import { freePlaids, listMembers, type Member } from "./members";
import { addDays } from "./time";
import { hashToken, newToken } from "./tokens";

export const INVITE_DAYS = 7;

/**
 * Запрошення: одноразове, 7 днів (4.1). Дитина не запрошує.
 * 24 байти дають 32 символи: Telegram пускає в startapp до 64.
 */
export async function createInvite(db: Db, now: Date, actor: Member) {
  if (actor.role === "CHILD") throw forbidden();
  const token = newToken(24);
  const expiresAt = addDays(now, INVITE_DAYS);
  await db.invite.create({
    data: { spaceId: actor.spaceId, createdById: actor.id, tokenHash: hashToken(token), expiresAt },
  });
  return { token, expiresAt };
}

async function usableInvite(db: Db, now: Date, token: string) {
  const invite = await db.invite.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { space: true, createdBy: { include: { user: { select: { displayName: true } } } } },
  });
  // Прострочене, використане й неіснуюче виглядають однаково.
  if (!invite || invite.usedAt || invite.expiresAt <= now || invite.space.deletedAt) throw notFound();
  return invite;
}

/** Що бачить людина за посиланням: хто кличе, чиї клаптики вже висять і які клітинки вільні. */
export async function previewInvite(db: Db, now: Date, actor: { userId: string }, token: string) {
  const invite = await usableInvite(db, now, token);
  const members = await listMembers(db, invite.spaceId);
  return {
    spaceId: invite.spaceId,
    spaceName: invite.space.name,
    inviterName: invite.createdBy.user.displayName,
    alreadyMember: members.some((m) => m.userId === actor.userId),
    members: members.map((m) => ({ name: m.user.displayName, plaid: m.plaid! })),
    freePlaids: freePlaids(members),
  };
}

/**
 * Вступ із вибраною клітинкою. Посилання забирає перший: двоє одночасно — вступає рівно один.
 * Зайнята клітинка: 409, а посилання лишається невикористаним, щоб вибрати іншу.
 */
export async function acceptInvite(db: Db, now: Date, actor: { userId: string }, input: { token: string; plaid: Plaid }) {
  const tokenHash = hashToken(input.token);
  try {
    return await db.$transaction(async (tx) => {
      const invite = await tx.invite.findUnique({ where: { tokenHash }, include: { space: true } });
      if (!invite || invite.usedAt || invite.expiresAt <= now || invite.space.deletedAt) throw notFound();

      const spaceId = invite.spaceId;
      const before = await tx.membership.findUnique({ where: { spaceId_userId: { spaceId, userId: actor.userId } } });
      // Уже живе тут: посилання не витрачаємо, воно ще знадобиться комусь іншому.
      if (before && !before.leftAt) return { spaceId };

      // Другий одночасний запит чекає тут на замок рядка і бачить usedAt першого.
      const claimed = await tx.invite.updateMany({ where: { id: invite.id, usedAt: null }, data: { usedAt: now } });
      if (claimed.count === 0) throw notFound();

      const membership = { role: invite.role, plaid: input.plaid, joinedAt: now, leftAt: null };
      if (before) await tx.membership.update({ where: { id: before.id }, data: membership });
      else await tx.membership.create({ data: { ...membership, spaceId, userId: actor.userId } });
      return { spaceId };
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict();
    if (error instanceof DomainError && error.code === "not_found") return alreadyJoined(db, actor, tokenHash, error);
    throw error;
  }
}

// Подвійне натискання тієї ж людини: другий запит програв гонку за посилання, але людина вже всередині.
async function alreadyJoined(db: Db, actor: { userId: string }, tokenHash: string, error: DomainError) {
  const invite = await db.invite.findUnique({ where: { tokenHash }, select: { spaceId: true } });
  if (!invite) throw error;
  const member = await db.membership.findFirst({ where: { spaceId: invite.spaceId, userId: actor.userId, leftAt: null } });
  if (!member) throw error;
  return { spaceId: invite.spaceId };
}
