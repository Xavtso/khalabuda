import { menuDay } from "@/domain/menu";
import { db } from "@/server/db";
import { requireMember, route } from "@/server/http";

type Params = { spaceId: string };

// «Кухня → Меню»: сьогодні, вечері наступних днів і «Що хочеш завтра?».
export const GET = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  return menuDay(db, ctx.now, member);
});
