import { invalid } from "@/domain/errors";
import { PHOTO_MAX_BYTES, PHOTO_SIDES, signedFileUrl, storePhoto, type PhotoKind } from "@/server/files";
import { requireMember, route } from "@/server/http";

type Params = { spaceId: string };

// Фото продукту, обкладинка чи сторінка зошита. Тіло — multipart із полями photo і kind.
export const POST = route<Params>(async (ctx) => {
  await requireMember(ctx, ctx.params.spaceId);
  const form = await ctx.req.formData().catch(() => null);
  const file = form?.get("photo");
  if (!(file instanceof File) || file.size === 0 || file.size > PHOTO_MAX_BYTES) throw invalid();
  const kind = String(form?.get("kind") ?? "product");
  if (!(kind in PHOTO_SIDES)) throw invalid();
  const name = await storePhoto(Buffer.from(await file.arrayBuffer()), kind as PhotoKind);
  if (!name) throw invalid();
  return { photo: name, url: signedFileUrl(name, ctx.now) };
});
