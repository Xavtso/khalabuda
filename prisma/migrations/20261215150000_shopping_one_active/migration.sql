-- Продукт у списку покупок лише раз: двоє, що додають «Молоко» одночасно, отримують один рядок.
CREATE UNIQUE INDEX "ShoppingItem_one_active_per_product" ON "ShoppingItem" ("productId") WHERE "boughtAt" IS NULL;
