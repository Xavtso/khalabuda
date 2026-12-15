import { z } from "zod";
import { createTask, homeTasks } from "@/domain/tasks";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { TaskInputSchema } from "@/server/schemas";

type Params = { spaceId: string };

export const GET = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  return homeTasks(db, ctx.now, member);
});

export const POST = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  const body = await readBody(ctx.req, TaskInputSchema.extend({ id: z.string().max(64) }));
  const task = await createTask(db, ctx.now, member, body);
  return { id: task.id };
});
