import { archiveSeries, editSeries, findSeries, seriesView } from "@/domain/series";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { SeriesSchema } from "@/server/schemas";

type Params = { spaceId: string; seriesId: string };

export const GET = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  return seriesView(db, ctx.now, member, ctx.params.seriesId);
});

export const PATCH = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  // Чужа серія мусить дати 404 раніше, ніж ми подивимось на тіло запиту.
  await findSeries(db, member, ctx.params.seriesId);
  const body = await readBody(ctx.req, SeriesSchema);
  await editSeries(db, ctx.now, member, ctx.params.seriesId, body);
  return { ok: true };
});

export const DELETE = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  await archiveSeries(db, ctx.now, member, ctx.params.seriesId);
  return { ok: true };
});
