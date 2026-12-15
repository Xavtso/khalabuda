import { findItem, setBought } from "@/domain/shopping";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { BoughtSchema } from "@/server/schemas";

type Params = { spaceId: string; itemId: string };

export const POST = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  await findItem(db, member, ctx.params.itemId);
  const { bought } = await readBody(ctx.req, BoughtSchema);
  return setBought(db, ctx.now, member, ctx.params.itemId, bought);
});
