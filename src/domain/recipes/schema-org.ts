// Рецепт зі сторінки за розміткою schema.org/Recipe у JSON-LD. Без мережі: сторінку приносить сервер.

import { parseIngredient, type IngredientLine } from "./ingredients";

export interface RecipeDraft {
  title: string;
  minutes: number | null;
  servings: number | null;
  ingredients: IngredientLine[];
  steps: string;
  image: string | null;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", laquo: "«", raquo: "»", mdash: "—", ndash: "–", hellip: "…" };

/** Текст без тегів і HTML-сутностей: у JSON-LD часто лежить «Борщ &amp; пампушки» чи <p>. */
export function plainText(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&([a-z]+);/gi, (whole, name: string) => ENTITIES[name.toLowerCase()] ?? whole)
    .replace(/[ \t ]+/g, " ")
    .trim();
}

/** «PT1H30M» → 90. Незрозуміле — null. */
export function isoMinutes(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const m = value.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:\d+S)?)?$/i);
  if (!m) return null;
  const total = Number(m[1] ?? 0) * 1440 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
  return total > 0 && total <= 1440 ? total : null;
}

function types(node: Record<string, unknown>): string[] {
  const t = node["@type"];
  return (Array.isArray(t) ? t : [t]).filter((x): x is string => typeof x === "string");
}

/** Шукає вузол Recipe будь-де: у масиві, у @graph, усередині mainEntity. */
function findRecipe(node: unknown, depth = 0): Record<string, unknown> | null {
  if (!node || typeof node !== "object" || depth > 6) return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findRecipe(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  const obj = node as Record<string, unknown>;
  if (types(obj).includes("Recipe")) return obj;
  for (const key of ["@graph", "mainEntity", "mainEntityOfPage", "itemListElement"]) {
    const found = findRecipe(obj[key], depth + 1);
    if (found) return found;
  }
  return null;
}

/** Кроки бувають рядком, списком рядків, HowToStep або HowToSection із вкладеними кроками. */
function stepsOf(value: unknown, depth = 0): string[] {
  if (depth > 4) return [];
  if (typeof value === "string") return plainText(value).split(/\n+/).map((s) => s.trim()).filter(Boolean);
  if (Array.isArray(value)) return value.flatMap((item) => stepsOf(item, depth + 1));
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    if (obj.itemListElement) return stepsOf(obj.itemListElement, depth + 1);
    return stepsOf(obj.text ?? obj.name, depth + 1);
  }
  return [];
}

function imageOf(value: unknown): string | null {
  if (typeof value === "string") return /^https?:\/\//i.test(value) ? value : null;
  if (Array.isArray(value)) return imageOf(value[0]);
  if (value && typeof value === "object") return imageOf((value as Record<string, unknown>).url);
  return null;
}

function servingsOf(value: unknown): number | null {
  const first = Array.isArray(value) ? value[0] : value;
  const n = typeof first === "number" ? first : Number(String(first ?? "").match(/\d+/)?.[0]);
  return Number.isInteger(n) && n >= 1 && n <= 12 ? n : null;
}

/** Рецепт зі сторінки або null, якщо розмітки schema.org/Recipe на ній немає. */
export function recipeFromHtml(html: string): RecipeDraft | null {
  const blocks = html.matchAll(/<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi);
  for (const [, raw] of blocks) {
    let data: unknown;
    try {
      data = JSON.parse(raw.trim());
    } catch {
      continue;
    }
    const recipe = findRecipe(data);
    if (!recipe) continue;
    const title = plainText(recipe.name).slice(0, 80);
    if (!title) continue;
    const lines = Array.isArray(recipe.recipeIngredient) ? recipe.recipeIngredient : [];
    const ingredients = lines
      .map((line) => parseIngredient(plainText(line)))
      .filter((line): line is IngredientLine => line !== null)
      .slice(0, 60);
    const prep = isoMinutes(recipe.prepTime);
    const cook = isoMinutes(recipe.cookTime);
    return {
      title,
      minutes: isoMinutes(recipe.totalTime) ?? (prep || cook ? Math.min(1440, (prep ?? 0) + (cook ?? 0)) : null),
      servings: servingsOf(recipe.recipeYield),
      ingredients,
      steps: stepsOf(recipe.recipeInstructions).join("\n").slice(0, 5000),
      image: imageOf(recipe.image),
    };
  }
  return null;
}
