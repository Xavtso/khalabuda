import { z } from "zod";
import { freePlaids, listMembers } from "@/domain/members";
import { setStatsEnabled } from "@/domain/stats";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";

export const GET = route<{ spaceId: string }>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  const members = await listMembers(db, member.spaceId);
  return {
    space: { id: member.space.id, name: member.space.name, timezone: member.space.timezone, statsEnabled: member.space.statsEnabled },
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

const Body = z.object({ statsEnabled: z.boolean() });

/** Тумблер «Статистика». Міняти може кожен мешканець: обмеження ролей у 4.1 його не стосуються. */
export const PATCH = route<{ spaceId: string }>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  const { statsEnabled } = await readBody(ctx.req, Body);
  return setStatsEnabled(db, ctx.now, member, statsEnabled);
});
