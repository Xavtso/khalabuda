import { z } from "zod";
import { changePlaid, leaveSpace } from "@/domain/members";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { PlaidSchema } from "@/server/schemas";

const Body = z.object({ plaid: PlaidSchema });

/** Своя клітинка. */
export const PATCH = route<{ spaceId: string }>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  const { plaid } = await readBody(ctx.req, Body);
  await changePlaid(db, ctx.now, member, plaid);
  return { ok: true };
});

/** Вийти з халабуди. */
export const DELETE = route<{ spaceId: string }>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  await leaveSpace(db, ctx.now, member);
  return { ok: true };
});
