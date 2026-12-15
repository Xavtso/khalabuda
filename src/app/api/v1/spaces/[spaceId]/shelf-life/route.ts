import { setShelfLife, shelfLife } from "@/domain/pantry";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { ShelfLifeSchema } from "@/server/schemas";
import type { ProductKind } from "@/generated/prisma/client";

type Params = { spaceId: string };

export const GET = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  return shelfLife(db, ctx.now, member);
});

export const PUT = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  const { kind, days } = await readBody(ctx.req, ShelfLifeSchema);
  return setShelfLife(db, ctx.now, member, kind as ProductKind, days);
});
