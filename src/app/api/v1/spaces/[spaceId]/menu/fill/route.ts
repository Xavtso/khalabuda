import { fillWeek } from "@/domain/menu";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { FillSchema } from "@/server/schemas";

type Params = { spaceId: string };

// «Заповнити» порожні дні стравами, для яких усе є.
export const POST = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  const { meal } = await readBody(ctx.req, FillSchema);
  return fillWeek(db, ctx.now, member, meal);
});
