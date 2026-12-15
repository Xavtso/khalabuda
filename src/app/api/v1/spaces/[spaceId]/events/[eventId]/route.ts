import { deleteEvent, eventView, findEvent, updateEvent } from "@/domain/calendar";
import { invalid } from "@/domain/errors";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { EditScopeSchema, EventSchema } from "@/server/schemas";

type Params = { spaceId: string; eventId: string };

// ?at= — первісний початок повтору, ?scope=one|following. Без них — уся подія від першого разу.
function occurrenceOf(url: URL) {
  const scope = EditScopeSchema.safeParse(url.searchParams.get("scope") ?? "following");
  if (!scope.success) throw invalid();
  return { at: url.searchParams.get("at"), scope: scope.data };
}

export const GET = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  return eventView(db, ctx.now, member, ctx.params.eventId, ctx.req.nextUrl.searchParams.get("at"));
});

export const PATCH = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  // Чужа подія мусить дати 404 раніше, ніж ми подивимось на тіло запиту.
  await findEvent(db, member, ctx.params.eventId);
  const { at, scope } = occurrenceOf(ctx.req.nextUrl);
  const body = await readBody(ctx.req, EventSchema);
  return updateEvent(db, ctx.now, member, ctx.params.eventId, at, scope, body);
});

export const DELETE = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  await findEvent(db, member, ctx.params.eventId);
  const { at, scope } = occurrenceOf(ctx.req.nextUrl);
  return deleteEvent(db, ctx.now, member, ctx.params.eventId, at, scope);
});
