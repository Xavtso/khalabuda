import { z } from "zod";
import { findHousemate, removeMember, setRole } from "@/domain/members";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";

type Params = { spaceId: string; memberId: string };
const Body = z.object({ role: z.enum(["ADULT", "CHILD"]) });

export const PATCH = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  // Чужа людина мусить дати 404 раніше, ніж ми подивимось на тіло запиту.
  await findHousemate(db, member, ctx.params.memberId);
  const { role } = await readBody(ctx.req, Body);
  await setRole(db, ctx.now, member, ctx.params.memberId, role);
  return { ok: true };
});

export const DELETE = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  await removeMember(db, ctx.now, member, ctx.params.memberId);
  return { ok: true };
});
