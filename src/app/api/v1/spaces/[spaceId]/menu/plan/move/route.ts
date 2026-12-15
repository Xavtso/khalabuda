import { movePlan } from "@/domain/menu";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { MoveSchema } from "@/server/schemas";

type Params = { spaceId: string };

// «Перенести на»: два дні міняються місцями.
export const POST = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  const body = await readBody(ctx.req, MoveSchema);
  await movePlan(db, ctx.now, member, body);
  return { ok: true };
});
