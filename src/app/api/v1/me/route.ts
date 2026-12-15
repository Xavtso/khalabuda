import { z } from "zod";
import { listMemberships } from "@/domain/members";
import { setTheme } from "@/domain/users";
import { db } from "@/server/db";
import { readBody, requireUser, route } from "@/server/http";
import { ThemeSchema } from "@/server/schemas";

export const GET = route(async (ctx) => {
  const user = await requireUser(ctx);
  const memberships = await listMemberships(db, user.id);
  return {
    user: { id: user.id, displayName: user.displayName, theme: user.theme },
    spaces: memberships.map((m) => ({
      id: m.space.id,
      name: m.space.name,
      timezone: m.space.timezone,
      role: m.role,
      plaid: m.plaid,
    })),
  };
});

const Body = z.object({ theme: ThemeSchema });

export const PATCH = route(async (ctx) => {
  const user = await requireUser(ctx);
  const { theme } = await readBody(ctx.req, Body);
  await setTheme(db, ctx.now, { userId: user.id }, theme);
  return { ok: true };
});
