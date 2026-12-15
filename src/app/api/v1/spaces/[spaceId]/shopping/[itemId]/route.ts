import { editItem, findItem, removeItem } from "@/domain/shopping";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { ShoppingItemSchema } from "@/server/schemas";

type Params = { spaceId: string; itemId: string };

export const PATCH = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  // Чужий рядок мусить дати 404 раніше, ніж ми подивимось на тіло запиту.
  await findItem(db, member, ctx.params.itemId);
  const body = await readBody(ctx.req, ShoppingItemSchema);
  await editItem(db, ctx.now, member, ctx.params.itemId, body);
  return { ok: true };
});

export const DELETE = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  await removeItem(db, ctx.now, member, ctx.params.itemId);
  return { ok: true };
});
