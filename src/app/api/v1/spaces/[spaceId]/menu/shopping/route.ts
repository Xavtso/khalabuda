import { buyWeek } from "@/domain/menu";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { WeekBuySchema } from "@/server/schemas";

type Params = { spaceId: string };

// «Докупити на тиждень» → «Додати в покупки».
export const POST = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  const { productIds } = await readBody(ctx.req, WeekBuySchema);
  return buyWeek(db, ctx.now, member, productIds);
});
