import { requireMember, readBody, route } from "@/server/http";
import { importRecipe } from "@/server/recipe-import";
import { RecipeImportSchema } from "@/server/schemas";

type Params = { spaceId: string };

// «Вставити посилання»: чернетка для форми, у базу нічого не пише, крім обкладинки.
export const POST = route<Params>(async (ctx) => {
  await requireMember(ctx, ctx.params.spaceId);
  const { url } = await readBody(ctx.req, RecipeImportSchema);
  return importRecipe(url, ctx.now);
});
