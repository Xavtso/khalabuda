import type { Prisma, StockLevel } from "@/generated/prisma/client";
import type { Db } from "@/server/db";
import { signedFileUrl } from "@/server/files";
import { conflict, invalid, notFound } from "./errors";
import { isUuid, type Member } from "./members";
import { markOut } from "./pantry";
import { DETAILS_MAX } from "./products/amount";
import {
  AMOUNT_LIMIT,
  INGREDIENTS_MAX,
  INGREDIENT_NAME_MAX,
  UNIT_MAX,
  amountText,
  ingredientName,
  scaleAmount,
  type IngredientLine,
} from "./recipes/ingredients";
import { addProducts, pictureUrl, productFor, type Tx } from "./shopping";
import { dateToDb, localDate } from "./time";

export const ORIGINS = ["Наш", "Мамин", "Бабусин", "Татів"] as const;
export const TITLE_MAX = 80;
const STEPS_MAX = 5000;
const PHOTOS_MAX = 6;
export const SERVINGS_MAX = 12;
const URL_MAX = 500;
const PHOTO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/;

export interface RecipeInput {
  title: string;
  minutes: number | null;
  origin: string | null;
  steps: string | null;
  /** На скільки порцій кількості. null — на всіх, хто живе в халабуді. */
  servings: number | null;
  ingredients: IngredientLine[];
  cover: string | null;
  /** Фото зі старого зошита: поки просто зберігаємо. */
  photos: string[];
  sourceUrl: string | null;
}

function clean(input: RecipeInput) {
  const title = input.title.trim().replace(/\s+/g, " ");
  const steps = input.steps?.trim() || null;
  const sourceUrl = input.sourceUrl?.trim() || null;
  if (!title || title.length > TITLE_MAX || (steps?.length ?? 0) > STEPS_MAX) throw invalid();
  if (input.minutes !== null && (!Number.isInteger(input.minutes) || input.minutes < 1 || input.minutes > 24 * 60)) throw invalid();
  if (input.servings !== null && (!Number.isInteger(input.servings) || input.servings < 1 || input.servings > SERVINGS_MAX)) throw invalid();
  if (input.origin !== null && !(ORIGINS as readonly string[]).includes(input.origin)) throw invalid();
  if (input.cover && !PHOTO.test(input.cover)) throw invalid();
  if (input.photos.length > PHOTOS_MAX || input.photos.some((p) => !PHOTO.test(p))) throw invalid();
  if (sourceUrl && (sourceUrl.length > URL_MAX || !/^https?:\/\//i.test(sourceUrl))) throw invalid();
  if (input.ingredients.length > INGREDIENTS_MAX) throw invalid();
  const ingredients = input.ingredients.map((line) => {
    const name = ingredientName(line.name);
    const unit = line.unit?.trim() || null;
    if (!name || name.length > INGREDIENT_NAME_MAX || (unit?.length ?? 0) > UNIT_MAX) throw invalid();
    if (line.amount !== null && !(line.amount > 0 && line.amount < AMOUNT_LIMIT)) throw invalid();
    return { name, amount: line.amount, unit: line.amount === null ? null : unit, optional: line.optional };
  });
  return { title, steps, sourceUrl, minutes: input.minutes, servings: input.servings, origin: input.origin, cover: input.cover, photos: input.photos, ingredients };
}

/**
 * Продукти рецепта. «Сметана 20%» і «сметана» — один продукт (T17), тож два рядки з ним зливаємо:
 * однакові одиниці додаємо, різні — лишаємо перший.
 */
async function writeIngredients(tx: Tx, actor: Member, recipeId: string, lines: ReturnType<typeof clean>["ingredients"]) {
  await tx.recipeIngredient.deleteMany({ where: { recipeId } });
  const rows = new Map<string, Prisma.RecipeIngredientCreateManyInput>();
  for (const line of lines) {
    const product = await productFor(tx, actor.spaceId, line.name);
    const known = rows.get(product.id);
    if (!known) {
      rows.set(product.id, {
        recipeId,
        productId: product.id,
        spaceId: actor.spaceId,
        amount: line.amount,
        unit: line.unit,
        optional: line.optional,
        position: rows.size,
      });
    } else if (known.amount !== null && line.amount !== null && known.unit === line.unit) {
      known.amount = Number(known.amount) + line.amount;
    }
  }
  if (rows.size) await tx.recipeIngredient.createMany({ data: [...rows.values()] });
}

/** «Зберегти рецепт». Повтор із тим самим id нічого не створює вдруге. */
export async function createRecipe(db: Db, _now: Date, actor: Member, input: RecipeInput & { id: string }) {
  if (!isUuid(input.id)) throw invalid();
  const data = clean(input);
  const again = await db.recipe.findUnique({ where: { id: input.id } });
  if (again) {
    if (again.spaceId !== actor.spaceId) throw conflict();
    return again;
  }
  return db.$transaction(async (tx) => {
    const servings = data.servings ?? Math.max(1, await tx.membership.count({ where: { spaceId: actor.spaceId, leftAt: null } }));
    const recipe = await tx.recipe.create({
      data: {
        id: input.id,
        spaceId: actor.spaceId,
        title: data.title,
        steps: data.steps,
        sourceUrl: data.sourceUrl,
        minutes: data.minutes,
        servings,
        origin: data.origin,
        coverKey: data.cover,
        photoKeys: data.photos,
      },
    });
    await writeIngredients(tx, actor, recipe.id, data.ingredients);
    return recipe;
  });
}

/** Чужий чи неіснуючий рецепт: 404 раніше, ніж обробник прочитає тіло. */
export async function findRecipe(db: Db, actor: Member, recipeId: string) {
  if (!isUuid(recipeId)) throw notFound();
  const recipe = await db.recipe.findFirst({ where: { id: recipeId, spaceId: actor.spaceId, archivedAt: null } });
  if (!recipe) throw notFound();
  return recipe;
}

export async function updateRecipe(db: Db, _now: Date, actor: Member, recipeId: string, input: RecipeInput) {
  const data = clean(input);
  return db.$transaction(async (tx) => {
    const recipe = await tx.recipe.findFirst({ where: { id: recipeId, spaceId: actor.spaceId, archivedAt: null } });
    if (!recipe) throw notFound();
    await tx.recipe.update({
      where: { id: recipe.id },
      data: {
        title: data.title,
        steps: data.steps,
        sourceUrl: data.sourceUrl,
        minutes: data.minutes,
        servings: data.servings ?? recipe.servings,
        origin: data.origin,
        coverKey: data.cover,
        photoKeys: data.photos,
      },
    });
    await writeIngredients(tx, actor, recipe.id, data.ingredients);
  });
}

/** «Видалити»: ховаємо, а не стираємо, бо на рецепт посилаються просьби й покупки. */
export async function archiveRecipe(db: Db, now: Date, actor: Member, recipeId: string) {
  await db.recipe.updateMany({ where: { id: recipeId, spaceId: actor.spaceId, archivedAt: null }, data: { archivedAt: now } });
}

// ---------- Що є вдома ----------

type IngredientRow = Prisma.RecipeIngredientGetPayload<{ include: { product: { include: { pantry: true } } } }>;

const AT_HOME: StockLevel[] = ["HAVE", "LOW"];

/** Продукт вдома: «Є» або «Мало» (4.5). «Закінчилось» і ніколи не куплене — ні. */
const atHome = (row: IngredientRow) => !!row.product.pantry && AT_HOME.includes(row.product.pantry.level);

/** Бракує, лише якщо продукт обовʼязковий, не основний (сіль, олія) і його немає вдома. */
export const isMissing = (row: IngredientRow) => !row.optional && !row.product.isStaple && !atHome(row);

export const withPantry = { ingredients: { include: { product: { include: { pantry: true } } }, orderBy: { position: "asc" } } } as const;

const coverUrl = (key: string | null, now: Date) => (key ? signedFileUrl(key, now) : null);

/** Рецепти халабуди з позначкою «Усе є» і тим, чого бракує. Пошук і фільтри — на екрані. */
export async function recipesList(db: Db, now: Date, actor: Member) {
  const recipes = await db.recipe.findMany({
    where: { spaceId: actor.spaceId, archivedAt: null },
    include: withPantry,
    orderBy: { createdAt: "asc" },
  });
  return recipes.map((recipe) => {
    const missing = recipe.ingredients.filter(isMissing);
    return {
      id: recipe.id,
      title: recipe.title,
      minutes: recipe.minutes,
      origin: recipe.origin,
      cover: coverUrl(recipe.coverKey, now),
      haveAll: missing.length === 0,
      missing: missing.map((row) => ({ name: row.product.name, picture: pictureUrl(row.product.picture, now) })),
      products: recipe.ingredients.map((row) => row.product.name),
    };
  });
}

/** Кроки — рядок на крок; нумерацію з тексту прибираємо, бо екран ставить свою. */
function stepLines(steps: string | null): string[] {
  return (steps ?? "")
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*\d+[.)]\s*/, "").trim())
    .filter(Boolean);
}

export async function recipeView(db: Db, now: Date, actor: Member, recipeId: string) {
  await findRecipe(db, actor, recipeId);
  const recipe = await db.recipe.findUniqueOrThrow({ where: { id: recipeId }, include: withPantry });
  const listed = await db.shoppingItem.findMany({
    where: { spaceId: actor.spaceId, boughtAt: null, productId: { in: recipe.ingredients.map((row) => row.productId) } },
    select: { productId: true },
  });
  const inList = new Set(listed.map((row) => row.productId));
  const ingredients = [...recipe.ingredients].sort((a, b) => Number(a.optional) - Number(b.optional));
  let host: string | null = null;
  try {
    host = recipe.sourceUrl ? new URL(recipe.sourceUrl).hostname.replace(/^www\./, "") : null;
  } catch {
    host = null;
  }

  return {
    id: recipe.id,
    title: recipe.title,
    minutes: recipe.minutes,
    origin: recipe.origin,
    source: host,
    cover: coverUrl(recipe.coverKey, now),
    photos: recipe.photoKeys.map((key) => signedFileUrl(key, now)),
    steps: stepLines(recipe.steps),
    servings: recipe.servings ?? 1,
    ingredients: ingredients.map((row) => ({
      productId: row.productId,
      name: row.product.name,
      picture: pictureUrl(row.product.picture, now),
      amount: row.amount === null ? null : Number(row.amount),
      unit: row.unit,
      optional: row.optional,
      level: row.product.pantry?.level ?? null,
      missing: isMissing(row),
      listed: inList.has(row.productId),
    })),
    edit: {
      title: recipe.title,
      minutes: recipe.minutes,
      origin: recipe.origin,
      steps: recipe.steps ?? "",
      servings: recipe.servings,
      cover: recipe.coverKey,
      photos: recipe.photoKeys,
      sourceUrl: recipe.sourceUrl,
      ingredients: ingredients.map((row) => ({
        name: row.product.name,
        amount: row.amount === null ? null : Number(row.amount),
        unit: row.unit,
        optional: row.optional,
      })),
    },
  };
}

// ---------- Докупити й приготували ----------

/** «400 г, до «Паста з лососем»»: у списку видно, скільки і для чого. */
function buyDetails(amount: number | null, unit: string | null, title: string): string {
  const purpose = `до «${title}»`;
  const text = [amountText(amount, unit), purpose].filter(Boolean).join(", ");
  return text.length <= DETAILS_MAX ? text : text.slice(0, DETAILS_MAX - 1) + "…";
}

/**
 * «Докупити»: вибрані продукти рецепта на стільки порцій, скільки на екрані (T19).
 * Те, що вже чекає в покупках, не додаємо; подвійне натискання не дублює рядків.
 */
export async function buyForRecipe(db: Db, _now: Date, actor: Member, recipeId: string, input: { servings: number; productIds: string[] }) {
  if (!Number.isInteger(input.servings) || input.servings < 1 || input.servings > SERVINGS_MAX) throw invalid();
  if (input.productIds.length > INGREDIENTS_MAX || input.productIds.some((id) => !isUuid(id))) throw invalid();
  return db.$transaction(async (tx) => {
    const recipe = await tx.recipe.findFirst({ where: { id: recipeId, spaceId: actor.spaceId, archivedAt: null }, include: { ingredients: true } });
    if (!recipe) throw notFound();
    const wanted = new Set(input.productIds);
    const rows = recipe.ingredients
      .filter((row) => wanted.has(row.productId))
      .map((row) => {
        const amount = row.amount === null ? null : scaleAmount(Number(row.amount), row.unit, recipe.servings ?? input.servings, input.servings);
        return { productId: row.productId, recipeId: recipe.id, details: buyDetails(amount, row.unit, recipe.title) };
      });
    const added = await addProducts(tx, actor, rows);
    return { added: added.length };
  });
}

/**
 * «Приготували»: що закінчилось, стає «Закінчилось» і йде в покупки.
 * Страва з сьогоднішнього меню стає зготованою: з цього рахуємо, хто готує.
 */
export async function cookedRecipe(db: Db, now: Date, actor: Member, recipeId: string, ranOut: string[]) {
  if (ranOut.length > INGREDIENTS_MAX || ranOut.some((id) => !isUuid(id))) throw invalid();
  return db.$transaction(async (tx) => {
    const recipe = await tx.recipe.findFirst({ where: { id: recipeId, spaceId: actor.spaceId, archivedAt: null }, include: { ingredients: true } });
    if (!recipe) throw notFound();
    const own = new Set(recipe.ingredients.map((row) => row.productId));
    if (ranOut.some((id) => !own.has(id))) throw invalid();
    const added = await markOut(tx, actor, ranOut);
    const plan = await tx.mealPlan.findFirst({
      where: { spaceId: actor.spaceId, date: dateToDb(localDate(now, actor.space.timezone)), recipeId, cookedAt: null },
      orderBy: { meal: "asc" },
    });
    // Кухар — той, кого записали в меню; якщо нікого, то той, хто натиснув.
    if (plan) await tx.mealPlan.update({ where: { id: plan.id }, data: { cookedAt: now, cookId: plan.cookId ?? actor.id } });
    return { added: added.length };
  });
}
