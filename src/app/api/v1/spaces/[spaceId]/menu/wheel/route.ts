import { spinWheel, wheelState } from "@/domain/menu";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { SpinSchema } from "@/server/schemas";

type Params = { spaceId: string };

/** ?date=2026-12-15&meal=DINNER — останнє обертання, якщо вже крутили. */
export const GET = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  const query = ctx.req.nextUrl.searchParams;
  return wheelState(db, ctx.now, member, query.get("date") ?? "", query.get("meal") ?? "");
});

// «Крутити»: переможця обирає сервер ще до анімації.
export const POST = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  const body = await readBody(ctx.req, SpinSchema);
  return spinWheel(db, ctx.now, member, body);
});
