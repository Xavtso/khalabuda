import { spaceStats } from "@/domain/stats";
import { db } from "@/server/db";
import { requireMember, route } from "@/server/http";

/** «Хто скільки зробив»: ?period=week|month|half|year. */
export const GET = route<{ spaceId: string }>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  return spaceStats(db, ctx.now, member, ctx.req.nextUrl.searchParams.get("period"));
});
