import { readBody, requireMember, route } from "@/server/http";
import { WishPreviewSchema } from "@/server/schemas";
import { previewWish } from "@/server/wish-preview";

type Params = { spaceId: string };

// Посилання в «Новому бажанні»: фото, назва й ціна зі сторінки. У базу нічого не пише, крім самих фото.
export const POST = route<Params>(async (ctx) => {
  await requireMember(ctx, ctx.params.spaceId);
  const { url } = await readBody(ctx.req, WishPreviewSchema);
  return previewWish(url, ctx.now);
});
