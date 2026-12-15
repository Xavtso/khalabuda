import { editTask, findTask, getTask } from "@/domain/tasks";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { TaskInputSchema } from "@/server/schemas";

type Params = { spaceId: string; taskId: string };

export const GET = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  return getTask(db, ctx.now, member, ctx.params.taskId);
});

export const PATCH = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  // Чужа справа мусить дати 404 раніше, ніж ми подивимось на тіло запиту.
  await findTask(db, member, ctx.params.taskId);
  const body = await readBody(ctx.req, TaskInputSchema);
  await editTask(db, ctx.now, member, ctx.params.taskId, body);
  return { ok: true };
});
