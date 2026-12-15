import { z } from "zod";
import { createEvent } from "@/domain/calendar";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { EventSchema } from "@/server/schemas";

type Params = { spaceId: string };

export const POST = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  const body = await readBody(ctx.req, EventSchema.extend({ id: z.string().max(64) }));
  return createEvent(db, ctx.now, member, body);
});
