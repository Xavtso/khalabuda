import type { Plaid } from "@/generated/prisma/client";
import type { Db } from "@/server/db";
import { conflict, invalid, isUniqueViolation } from "./errors";

export const NAME_MAX = 40;

/**
 * Перший запуск без запрошення: людина ставить свою халабуду й стає OWNER.
 * id задає клієнт, тож повторне натискання повертає вже створену, а не другу.
 */
export async function createSpace(
  db: Db,
  now: Date,
  actor: { userId: string },
  input: { id: string; name: string; plaid: Plaid },
) {
  const name = input.name.trim();
  if (!name || name.length > NAME_MAX) throw invalid();

  const existing = await db.space.findUnique({ where: { id: input.id }, include: { members: true } });
  if (existing) return sameAuthor(existing, actor.userId);

  try {
    return await db.space.create({
      data: {
        id: input.id,
        name,
        createdAt: now,
        members: { create: { userId: actor.userId, role: "OWNER", plaid: input.plaid, joinedAt: now } },
      },
    });
  } catch (error) {
    // Два однакові запити одночасно: другий бачить запис першого.
    if (!isUniqueViolation(error)) throw error;
    const again = await db.space.findUniqueOrThrow({ where: { id: input.id }, include: { members: true } });
    return sameAuthor(again, actor.userId);
  }
}

function sameAuthor<S extends { members: { userId: string }[] }>(space: S, userId: string): S {
  // Чужий id не дає нічого дізнатись про ту халабуду, лише що id зайнятий.
  if (!space.members.some((m) => m.userId === userId)) throw conflict();
  return space;
}
