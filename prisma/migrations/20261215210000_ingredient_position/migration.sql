-- Продукти рецепта показуємо в тому порядку, як їх записали.
ALTER TABLE "RecipeIngredient" ADD COLUMN "position" INTEGER NOT NULL DEFAULT 0;
