import { setCook } from "@/domain/menu";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { CookSchema } from "@/server/schemas";

type Params = { spaceId: string };

// «Хто готує», «Я готую».
export const PUT = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  const body = await readBody(ctx.req, CookSchema);
  await setCook(db, ctx.now, member, body);
  return { ok: true };
});
