import { invalid } from "@/domain/errors";
import { PHOTO_MAX_BYTES, signedFileUrl, storePhoto } from "@/server/files";
import { requireMember, route } from "@/server/http";

type Params = { spaceId: string };

// Фото продукту з форми «Що купити». Тіло — multipart із полем photo.
export const POST = route<Params>(async (ctx) => {
  await requireMember(ctx, ctx.params.spaceId);
  const form = await ctx.req.formData().catch(() => null);
  const file = form?.get("photo");
  if (!(file instanceof File) || file.size === 0 || file.size > PHOTO_MAX_BYTES) throw invalid();
  const name = await storePhoto(Buffer.from(await file.arrayBuffer()));
  if (!name) throw invalid();
  return { photo: name, url: signedFileUrl(name, ctx.now) };
});
