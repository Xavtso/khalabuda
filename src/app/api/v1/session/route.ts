import { z } from "zod";
import { startSession } from "@/domain/session";
import { db } from "@/server/db";
import { botToken } from "@/server/env";
import { readBody, route } from "@/server/http";

const Body = z.object({ initData: z.string().min(1).max(8192) });

export const POST = route(async (ctx) => {
  const { initData } = await readBody(ctx.req, Body);
  const session = await startSession(db, ctx.now, { initData, botToken: botToken() });
  return { token: session.token, expiresAt: session.expiresAt };
});
