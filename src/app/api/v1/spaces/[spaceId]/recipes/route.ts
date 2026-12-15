import { z } from "zod";
import { createRecipe, recipesList } from "@/domain/recipes";
import { db } from "@/server/db";
import { readBody, requireMember, route } from "@/server/http";
import { RecipeSchema } from "@/server/schemas";

type Params = { spaceId: string };

export const GET = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  return recipesList(db, ctx.now, member);
});

export const POST = route<Params>(async (ctx) => {
  const { member } = await requireMember(ctx, ctx.params.spaceId);
  const body = await readBody(ctx.req, RecipeSchema.extend({ id: z.string().max(64) }));
  const recipe = await createRecipe(db, ctx.now, member, body);
  return { id: recipe.id };
});
