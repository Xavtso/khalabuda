import type { Db } from "@/server/db";
import { notFound } from "./errors";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Межа халабуди: людина мусить жити в ній зараз. Неіснуюча, чужа, видалена халабуда
 * чи кривий id дають ту саму 404, щоб не можна було дізнатись, що щось існує.
 */
export async function findMembership(db: Db, userId: string, spaceId: string) {
  if (!UUID.test(spaceId)) throw notFound();
  const membership = await db.membership.findFirst({
    where: { spaceId, userId, leftAt: null, space: { deletedAt: null } },
    include: { space: true },
  });
  if (!membership) throw notFound();
  return membership;
}

/** Халабуди, де людина живе зараз. */
export function listMemberships(db: Db, userId: string) {
  return db.membership.findMany({
    where: { userId, leftAt: null, space: { deletedAt: null } },
    include: { space: true },
    orderBy: { joinedAt: "asc" },
  });
}

/** Хто живе в халабуді, у порядку приходу: так само стоять клаптики на канопі. */
export function listMembers(db: Db, spaceId: string) {
  return db.membership.findMany({
    where: { spaceId, leftAt: null },
    include: { user: { select: { displayName: true } } },
    orderBy: { joinedAt: "asc" },
  });
}
