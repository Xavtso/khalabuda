import { undoFill } from "@/domain/menu";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { UndoFillSchema } from "@/server/schemas";

type Params = { spaceId: string };

// «Повернути» після «Заповнити».
export const POST = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  const { filled } = await readBody(ctx.req, UndoFillSchema);
  await undoFill(db, ctx.now, member, filled);
  return { ok: true };
});
