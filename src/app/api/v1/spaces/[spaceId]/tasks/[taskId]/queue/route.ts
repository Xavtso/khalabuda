import { queueAct } from "@/domain/series";
import { findTask } from "@/domain/tasks";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { QueueActionSchema } from "@/server/schemas";

type Params = { spaceId: string; taskId: string };

/** Обмін днем і «Повернути» для справи з черги. */
export const POST = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  await findTask(db, member, ctx.params.taskId);
  const { action } = await readBody(ctx.req, QueueActionSchema);
  await queueAct(db, ctx.now, member, ctx.params.taskId, action);
  return { ok: true };
});
