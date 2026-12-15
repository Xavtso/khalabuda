import { createWish, wishBoard } from "@/domain/wishes";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { NewWishSchema } from "@/server/schemas";

type Params = { spaceId: string };

export const GET = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  return wishBoard(db, ctx.now, member);
});

export const POST = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  return createWish(db, ctx.now, member, await readBody(ctx.req, NewWishSchema));
});
