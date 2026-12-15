import { act, findTask } from "@/domain/tasks";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { TaskActionSchema } from "@/server/schemas";

type Params = { spaceId: string; taskId: string };

export const POST = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  // Чужа справа мусить дати 404 раніше, ніж ми подивимось на тіло запиту.
  await findTask(db, member, ctx.params.taskId);
  const { action, reward, due } = await readBody(ctx.req, TaskActionSchema);
  await act(db, ctx.now, member, ctx.params.taskId, action, { reward: reward ?? null, due: due ?? null });
  return { ok: true };
});
