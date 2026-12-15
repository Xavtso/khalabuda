import { buyLow } from "@/domain/pantry";
import { db } from "@/server/db";
import { requireMember, route } from "@/server/http";

type Params = { spaceId: string };

// «У покупки» на картці «Закінчується».
export const POST = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  return buyLow(db, ctx.now, member);
});
