import { menuWeek } from "@/domain/menu";
import { db } from "@/server/db";
import { requireMember, route } from "@/server/http";

type Params = { spaceId: string };

/** ?meal=DINNER — «Меню на тиждень» для одного прийому їжі. */
export const GET = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  return menuWeek(db, ctx.now, member, ctx.req.nextUrl.searchParams.get("meal") ?? "");
});
