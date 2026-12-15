import { deleteWish, ownWish, updateWish } from "@/domain/wishes";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { WishSchema } from "@/server/schemas";

type Params = { spaceId: string; wishId: string };

export const PATCH = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  // Чуже бажання мусить дати 404 раніше, ніж ми подивимось на тіло запиту.
  await ownWish(db, member, ctx.params.wishId);
  return updateWish(db, ctx.now, member, ctx.params.wishId, await readBody(ctx.req, WishSchema));
});

export const DELETE = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  return deleteWish(db, ctx.now, member, ctx.params.wishId);
});
