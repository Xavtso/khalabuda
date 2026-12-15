import { invalid } from "@/domain/errors";
import { db } from "@/server/db";
import { requireMember, route } from "@/server/http";
import { RECEIPT_PDF_MAX_BYTES, readReceiptPdf } from "@/server/receipt-pdf";

type Params = { spaceId: string };

// «Або вибрати PDF тут»: multipart із полем pdf.
export const POST = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  const form = await ctx.req.formData().catch(() => null);
  const file = form?.get("pdf");
  if (!(file instanceof File) || file.size === 0 || file.size > RECEIPT_PDF_MAX_BYTES) throw invalid();
  return readReceiptPdf(db, ctx.now, member, new Uint8Array(await file.arrayBuffer()));
});
