import { removeLink } from "@/domain/phone-calendars";
import { db } from "@/server/db";
import { requireMember, route } from "@/server/http";

/** «Прибрати»: календар і вся його зайнятість зникають. */
export const DELETE = route<{ spaceId: string; linkId: string }>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  await removeLink(db, ctx.now, member, ctx.params.linkId);
  return { ok: true };
});
