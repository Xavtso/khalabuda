import { clearPlan, setPlan } from "@/domain/menu";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { PlanSchema } from "@/server/schemas";

type Params = { spaceId: string };

// Страва, «Замовимо», «Залишки» чи «Спитати всіх» на день і прийом їжі.
export const PUT = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  const body = await readBody(ctx.req, PlanSchema);
  await setPlan(db, ctx.now, member, body);
  return { ok: true };
});

/** ?date=2026-12-17&meal=DINNER — «Прибрати». */
export const DELETE = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  const query = ctx.req.nextUrl.searchParams;
  await clearPlan(db, ctx.now, member, query.get("date") ?? "", query.get("meal") ?? "");
  return { ok: true };
});
