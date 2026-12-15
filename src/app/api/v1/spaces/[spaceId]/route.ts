import { freePlaids, listMembers } from "@/domain/members";
import { db } from "@/server/db";
import { requireMember, route } from "@/server/http";

export const GET = route<{ spaceId: string }>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  const members = await listMembers(db, member.spaceId);
  return {
    space: { id: member.space.id, name: member.space.name, timezone: member.space.timezone },
    me: { id: member.id, role: member.role, plaid: member.plaid },
    members: members.map((m) => ({
      id: m.id,
      displayName: m.user.displayName,
      plaid: m.plaid,
      role: m.role,
      isMe: m.id === member.id,
    })),
    freePlaids: freePlaids(members),
  };
});
