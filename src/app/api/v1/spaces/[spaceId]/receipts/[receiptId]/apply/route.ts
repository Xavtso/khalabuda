import { applyReceipt, ownReceipt } from "@/domain/receipts";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { ApplyReceiptSchema } from "@/server/schemas";

type Params = { spaceId: string; receiptId: string };

export const POST = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  // Чужий чек мусить дати 404 раніше, ніж ми подивимось на тіло запиту.
  await ownReceipt(db, member, ctx.params.receiptId);
  return applyReceipt(db, ctx.now, member, ctx.params.receiptId, await readBody(ctx.req, ApplyReceiptSchema));
});
