import { z } from "zod";
import { addIcsLink, LINK_LABEL_MAX } from "@/domain/phone-calendars";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { fetchIcs, sealer } from "@/server/ics-fetch";

const Body = z.object({
  url: z.string().max(2000),
  label: z.string().max(LINK_LABEL_MAX * 2),
  shareMode: z.enum(["TITLES", "BUSY"]),
});

/** Календар з телефона за посиланням: Apple, Outlook чи будь-який ICS. */
export const POST = route<{ spaceId: string }>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  const body = await readBody(ctx.req, Body);
  return addIcsLink(db, ctx.now, member, body, fetchIcs, sealer);
});
