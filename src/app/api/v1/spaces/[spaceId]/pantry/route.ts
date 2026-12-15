import { pantryView, putProduct, setLevels } from "@/domain/pantry";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { LevelsSchema, PutProductSchema } from "@/server/schemas";

type Params = { spaceId: string };

export const GET = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  return pantryView(db, ctx.now, member);
});

// «Покласти вдома».
export const POST = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  const body = await readBody(ctx.req, PutProductSchema);
  return putProduct(db, ctx.now, member, body);
});

// «Є», «Мало», «Закінчилось» для вибраних продуктів.
export const PATCH = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  const { productIds, level } = await readBody(ctx.req, LevelsSchema);
  return setLevels(db, ctx.now, member, productIds, level);
});
