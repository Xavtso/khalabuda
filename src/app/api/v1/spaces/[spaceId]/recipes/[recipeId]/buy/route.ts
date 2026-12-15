import { buyForRecipe, findRecipe } from "@/domain/recipes";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { RecipeBuySchema } from "@/server/schemas";

type Params = { spaceId: string; recipeId: string };

// «Докупити»: вибране з «Бракує» на стільки порцій, скільки на екрані.
export const POST = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  await findRecipe(db, member, ctx.params.recipeId);
  const body = await readBody(ctx.req, RecipeBuySchema);
  return buyForRecipe(db, ctx.now, member, ctx.params.recipeId, body);
});
