import { cookedRecipe, findRecipe } from "@/domain/recipes";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { RecipeCookedSchema } from "@/server/schemas";

type Params = { spaceId: string; recipeId: string };

// «Приготували»: що закінчилось, іде в покупки.
export const POST = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  await findRecipe(db, member, ctx.params.recipeId);
  const { ranOut } = await readBody(ctx.req, RecipeCookedSchema);
  return cookedRecipe(db, ctx.now, member, ctx.params.recipeId, ranOut);
});
