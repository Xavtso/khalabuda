import { z } from "zod";
import { createSeries } from "@/domain/series";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { SeriesSchema } from "@/server/schemas";

type Params = { spaceId: string };

export const POST = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  const body = await readBody(ctx.req, SeriesSchema.extend({ id: z.string().max(64) }));
  return createSeries(db, ctx.now, member, body);
});
