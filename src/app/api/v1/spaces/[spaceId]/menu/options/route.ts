import { menuOptions } from "@/domain/menu";
import { db } from "@/server/db";
import { requireMember, route } from "@/server/http";

type Params = { spaceId: string };

// Страви для «Вибрати страву»: що можна приготувати, що скоро зіпсується, чого бракує.
export const GET = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  return menuOptions(db, ctx.now, member);
});
