import { z } from "zod";
import { createSpace, NAME_MAX } from "@/domain/spaces";
import { db } from "@/server/db";
import { readBody, requireUser, route } from "@/server/http";
import { PlaidSchema } from "@/server/schemas";

const Body = z.object({ id: z.uuid(), name: z.string().min(1).max(NAME_MAX), plaid: PlaidSchema });

export const POST = route(async (ctx) => {
  const user = await requireUser(ctx);
  const input = await readBody(ctx.req, Body);
  const space = await createSpace(db, ctx.now, { userId: user.id }, input);
  return { id: space.id };
});
