import { reserveWish, unreserveWish } from "@/domain/wishes";
import { db } from "@/server/db";
import { requireMember, route } from "@/server/http";

type Params = { spaceId: string; wishId: string };

// «Подарую» і «Передумав». Власник бажання тут завжди отримує 404, як на неіснуюче.
export const PUT = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  return reserveWish(db, ctx.now, member, ctx.params.wishId);
});

export const DELETE = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  return unreserveWish(db, ctx.now, member, ctx.params.wishId);
});
