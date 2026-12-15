import { productHints } from "@/domain/shopping";
import { db } from "@/server/db";
import { requireMember, route } from "@/server/http";

type Params = { spaceId: string };

export const GET = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  return productHints(db, ctx.now, member);
});
