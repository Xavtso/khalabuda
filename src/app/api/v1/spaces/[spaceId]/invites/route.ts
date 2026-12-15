import { createInvite } from "@/domain/invites";
import { db } from "@/server/db";
import { botUsername } from "@/server/env";
import { requireMember, route } from "@/server/http";

export const POST = route<{ spaceId: string }>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  const { token, expiresAt } = await createInvite(db, ctx.now, member);
  const bot = botUsername();
  // Без бота в розробці посилання веде просто в застосунок, щоб вступ можна було пройти в браузері.
  const link = bot ? `https://t.me/${bot}?startapp=${token}` : `${ctx.req.nextUrl.origin}/?startapp=${token}`;
  return { link, expiresAt };
});
