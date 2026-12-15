import type { Theme } from "@/generated/prisma/client";
import type { Db } from "@/server/db";

/** Вигляд зберігаємо за людиною, а не за телефоном: на другому пристрої той самий. */
export async function setTheme(db: Db, _now: Date, actor: { userId: string }, theme: Theme) {
  await db.user.update({ where: { id: actor.userId }, data: { theme } });
}

/** Людина сама натиснула /start: бот знову може їй писати (після 403 ми замовкли). */
export async function unblockBot(db: Db, telegramId: string) {
  await db.user.updateMany({
    where: { botBlockedAt: { not: null }, identities: { some: { provider: "TELEGRAM", providerUserId: telegramId } } },
    data: { botBlockedAt: null },
  });
}
