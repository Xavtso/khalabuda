import { answerInvite, findSeries } from "@/domain/series";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { AgreeSchema } from "@/server/schemas";

type Params = { spaceId: string; seriesId: string };

/** «Домовились» чи «Не можу» на запрошення в чергу. */
export const POST = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  await findSeries(db, member, ctx.params.seriesId);
  const { agree } = await readBody(ctx.req, AgreeSchema);
  await answerInvite(db, ctx.now, member, ctx.params.seriesId, agree);
  return { ok: true };
});
