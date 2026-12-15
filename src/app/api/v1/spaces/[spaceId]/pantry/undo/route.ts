import { undoLevels } from "@/domain/pantry";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { UndoLevelsSchema } from "@/server/schemas";

type Params = { spaceId: string };

// «Повернути» після «Закінчилось».
export const POST = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  const body = await readBody(ctx.req, UndoLevelsSchema);
  return undoLevels(db, ctx.now, member, body);
});
