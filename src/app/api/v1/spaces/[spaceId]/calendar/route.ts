import { calendarDays } from "@/domain/calendar";
import { db } from "@/server/db";
import { requireMember, route } from "@/server/http";

type Params = { spaceId: string };

/** ?from=2026-12-14&days=7 — тиждень, days=1 — день. Без from — від сьогодні. */
export const GET = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  const query = ctx.req.nextUrl.searchParams;
  return calendarDays(db, ctx.now, member, query.get("from"), Number(query.get("days") ?? 1));
});
