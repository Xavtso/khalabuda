import { archiveRecipe, findRecipe, recipeView, updateRecipe } from "@/domain/recipes";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { RecipeSchema } from "@/server/schemas";

type Params = { spaceId: string; recipeId: string };

export const GET = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  return recipeView(db, ctx.now, member, ctx.params.recipeId);
});

export const PATCH = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  // Чужий рецепт мусить дати 404 раніше, ніж ми подивимось на тіло запиту.
  await findRecipe(db, member, ctx.params.recipeId);
  const body = await readBody(ctx.req, RecipeSchema);
  return updateRecipe(db, ctx.now, member, ctx.params.recipeId, body);
});

export const DELETE = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  await findRecipe(db, member, ctx.params.recipeId);
  return archiveRecipe(db, ctx.now, member, ctx.params.recipeId);
});
