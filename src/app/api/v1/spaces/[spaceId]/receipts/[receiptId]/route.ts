import { cancelReceipt, receiptView } from "@/domain/receipts";
import { db } from "@/server/db";
import { requireMember, route } from "@/server/http";

type Params = { spaceId: string; receiptId: string };

export const GET = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  return receiptView(db, ctx.now, member, ctx.params.receiptId);
});

export const DELETE = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  return cancelReceipt(db, ctx.now, member, ctx.params.receiptId);
});
