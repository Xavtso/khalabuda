import { z } from "zod";
import { phoneCalendars, setAppleFeed } from "@/domain/phone-calendars";
import { db } from "@/server/db";
import { appUrl } from "@/server/env";
import { readBody, requireMember, route } from "@/server/http";
import { sealer } from "@/server/ics-fetch";

/** «Календарі»: що підʼєднано з телефона і чи увімкнена підписка. */
export const GET = route<{ spaceId: string }>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  return phoneCalendars(db, ctx.now, member, sealer);
});

const Body = z.object({ apple: z.boolean().optional(), onlyMine: z.boolean().optional() });

/** Підписка Apple: увімкнули — віддаємо посилання, щоб одразу відкрити його в телефоні. */
export const PUT = route<{ spaceId: string }>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  const body = await readBody(ctx.req, Body);
  const { token } = await setAppleFeed(db, ctx.now, member, { on: body.apple, onlyMine: body.onlyMine });
  if (!token) return { url: null };
  const url = new URL(`/ics/${token}`, appUrl() || ctx.req.nextUrl.origin);
  url.searchParams.set("subscribe", "1");
  return { url: url.toString() };
});
