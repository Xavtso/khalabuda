import { z } from "zod";
import { addItem, shoppingList } from "@/domain/shopping";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { ShoppingItemSchema } from "@/server/schemas";

type Params = { spaceId: string };

export const GET = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  return shoppingList(db, ctx.now, member);
});

export const POST = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  const body = await readBody(ctx.req, ShoppingItemSchema.extend({ id: z.string().max(64) }));
  const { item, existed, name } = await addItem(db, ctx.now, member, body);
  return { id: item.id, existed, name };
});
