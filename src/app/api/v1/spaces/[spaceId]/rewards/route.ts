import { rewards } from "@/domain/tasks";
import { db } from "@/server/db";
import { requireMember, route } from "@/server/http";

export const GET = route<{ spaceId: string }>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  return rewards(db, ctx.now, member);
});
