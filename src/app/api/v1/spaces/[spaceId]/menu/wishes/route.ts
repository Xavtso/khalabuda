import { mealAsk, setWishes } from "@/domain/menu";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { WishesSchema } from "@/server/schemas";

type Params = { spaceId: string };

/** «Що хочеш завтра?». ?date=2026-12-17 — на інший день тижня. */
export const GET = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  return mealAsk(db, ctx.now, member, ctx.req.nextUrl.searchParams.get("date"));
});

// «Готово»: свої побажання на день.
export const PUT = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  const { date, choices } = await readBody(ctx.req, WishesSchema);
  await setWishes(db, ctx.now, member, date, choices);
  return { ok: true };
});
