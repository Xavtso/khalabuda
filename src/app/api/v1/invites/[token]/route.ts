import { z } from "zod";
import { acceptInvite, previewInvite } from "@/domain/invites";
import { db } from "@/server/db";
import { readBody, requireUser, route } from "@/server/http";
import { PlaidSchema } from "@/server/schemas";

// Єдиний маршрут з даними халабуди без requireMember: сам токен і є дозвіл зазирнути.
export const GET = route<{ token: string }>(async (ctx) => {
  const user = await requireUser(ctx);
  return previewInvite(db, ctx.now, { userId: user.id }, ctx.params.token);
});

const Body = z.object({ plaid: PlaidSchema });

export const POST = route<{ token: string }>(async (ctx) => {
  const user = await requireUser(ctx);
  const { plaid } = await readBody(ctx.req, Body);
  return acceptInvite(db, ctx.now, { userId: user.id }, { token: ctx.params.token, plaid });
});
