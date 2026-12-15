import { listMemberships } from "@/domain/members";
import { db } from "@/server/db";
import { requireUser, route } from "@/server/http";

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
