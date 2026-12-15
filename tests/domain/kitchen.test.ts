import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Member } from "@/domain/members";
import { pantryView, putProduct, setLevels, setShelfLife, type PutInput } from "@/domain/pantry";
import { buyForRecipe, createRecipe, recipeView, recipesList, type RecipeInput } from "@/domain/recipes";
import { parseIngredient } from "@/domain/recipes/ingredients";
import { addItem, removeItem, setBought, shoppingList } from "@/domain/shopping";
import { resetDb, testDb } from "../helpers/db";
import { NOW, household, member, person } from "../helpers/people";

beforeEach(resetDb);
afterAll(() => testDb.$disconnect());

async function couple() {
  const [olya, taras] = [await person("Оля"), await person("Тарас")];
  const space = await household(olya, [{ ...taras, plaid: "BLUE" }]);
  return { olya: await member(olya.userId, space.id), taras: await member(taras.userId, space.id) };
}

/** 10:00 за Києвом у вказаний день. */
const day = (date: string) => new Date(`${date}T10:00:00+02:00`);

async function put(who: Member, name: string, extra: Partial<PutInput> = {}, at = NOW) {
  return putProduct(testDb, at, who, { name, place: "FRIDGE", level: "HAVE", eatDays: null, note: null, ...extra });
}

async function recipe(who: Member, title: string, servings: number, lines: string[]) {
  const input: RecipeInput = {
    title,
    minutes: null,
    origin: null,
    steps: null,
    servings,
    ingredients: lines.map((line) => parseIngredient(line)!),
    cover: null,
    photos: [],
    sourceUrl: null,
  };
  return createRecipe(testDb, NOW, who, { ...input, id: randomUUID() });
}

async function canCook(who: Member, title: string) {
  const found = (await recipesList(testDb, NOW, who)).find((r) => r.title === title)!;
  return { haveAll: found.haveAll, missing: found.missing.map((m) => m.name) };
}

describe("T17. «Усе є»", () => {
  it("«Мало» рахується, «Закінчилось» ні, сіль і необовʼязкове не рахуємо, «сметана 20%» — та сама сметана", async () => {
    const { olya, taras } = await couple();
    await put(olya, "Сир кисломолочний");
    await put(olya, "Борошно", { place: "SHELF" });
    const sourCream = await put(olya, "Сметана", { level: "LOW" });
    const eggs = await put(olya, "Яйця");
    await setLevels(testDb, NOW, olya, [eggs.productId], "OUT");

    await recipe(taras, "Сирники", 3, [
      "Сир кисломолочний 500 г",
      "Яйця 2",
      "Борошно 3 ложки",
      "Сметана 20% 100 г",
      "Сіль",
      "Ваніль за бажанням",
    ]);

    const cream = (await testDb.recipeIngredient.findMany({ include: { product: true } })).find((i) => i.product.name.startsWith("Сметана"))!;
    expect(cream.productId).toBe(sourCream.productId);

    expect(await canCook(olya, "Сирники")).toEqual({ haveAll: false, missing: ["Яйця"] });

    await setLevels(testDb, NOW, olya, [eggs.productId], "LOW");
    expect(await canCook(olya, "Сирники")).toEqual({ haveAll: true, missing: [] });

    await setLevels(testDb, NOW, olya, [sourCream.productId], "OUT");
    expect(await canCook(olya, "Сирники")).toEqual({ haveAll: false, missing: ["Сметана"] });
  });
});

describe("T18. Терміни", () => {
  async function label(who: Member, name: string, date: string) {
    const view = await pantryView(testDb, day(date), who);
    return view.soon.find((s) => s.name === name)?.label ?? null;
  }

  it("мʼясо від 15.12: ще 2 дні, краще до завтра, краще сьогодні, перевір", async () => {
    const { olya } = await couple();
    await put(olya, "Мʼясо", {}, day("2026-12-15"));
    const seen = [];
    for (const date of ["2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"]) seen.push(await label(olya, "Мʼясо", date));
    expect(seen).toEqual(["ще 2 дні", "краще до завтра", "краще сьогодні", "перевір, чи ще добре"]);
  });

  it("свій термін сильніший за типовий, навіть за свій термін типу", async () => {
    const { olya } = await couple();
    await setShelfLife(testDb, NOW, olya, "MEAT", 1);
    await put(olya, "Курка", { eatDays: 5 }, day("2026-12-15"));
    await put(olya, "Свинина", {}, day("2026-12-15"));

    expect(await label(olya, "Курка", "2026-12-15")).toBe(null);
    expect(await label(olya, "Курка", "2026-12-17")).toBe("ще 3 дні");
    expect(await label(olya, "Свинина", "2026-12-15")).toBe("краще до завтра");
  });

  it("морозилка мовчить, а з холодильника відлік від дня, коли переклали", async () => {
    const { olya } = await couple();
    await put(olya, "Фарш", { place: "FREEZER" }, day("2026-12-15"));
    for (const date of ["2026-12-15", "2026-12-18", "2026-12-25"]) expect(await label(olya, "Фарш", date)).toBe(null);

    await put(olya, "Фарш", { place: "FRIDGE" }, day("2026-12-25"));
    expect(await label(olya, "Фарш", "2026-12-25")).toBe("ще 2 дні");
    expect(await label(olya, "Фарш", "2026-12-27")).toBe("краще сьогодні");
  });

  it("нова покупка починає заново", async () => {
    const { olya } = await couple();
    await put(olya, "Мʼясо", {}, day("2026-12-15"));
    expect(await label(olya, "Мʼясо", "2026-12-18")).toBe("перевір, чи ще добре");

    const { item } = await addItem(testDb, day("2026-12-18"), olya, {
      id: randomUUID(),
      name: "Мʼясо",
      amount: null,
      unit: null,
      details: null,
      brand: null,
      priority: "NEED",
    });
    await setBought(testDb, day("2026-12-18"), olya, item.id, true);
    expect(await label(olya, "Мʼясо", "2026-12-18")).toBe("ще 2 дні");
  });
});

describe("T19. Докупити для рецепта", () => {
  async function waiting(who: Member) {
    const list = await shoppingList(testDb, NOW, who);
    return list.need.map((i) => ({ name: i.name, details: i.details }));
  }

  it("400 г лосося на 3 порції, 530 г на 4; подвійне натискання й те, що вже в покупках, не дублюються", async () => {
    const { olya, taras } = await couple();
    await put(olya, "Макарони", { place: "SHELF" });
    await put(olya, "Цибуля", { place: "SHELF" });
    const pasta = await recipe(olya, "Паста з лососем", 3, ["Лосось 400 г", "Вершки 200 мл", "Макарони 300 г", "Цибуля 1"]);
    await addItem(testDb, NOW, taras, { id: randomUUID(), name: "Вершки", amount: null, unit: null, details: "10%", brand: null, priority: "NEED" });

    const view = await recipeView(testDb, NOW, olya, pasta.id);
    const missing = view.ingredients.filter((i) => i.missing);
    expect(missing.map((i) => i.name)).toEqual(["Лосось", "Вершки"]);
    const ids = missing.map((i) => i.productId);

    await buyForRecipe(testDb, NOW, olya, pasta.id, { servings: 3, productIds: ids });
    expect(await waiting(olya)).toEqual([
      { name: "Вершки", details: "10%" },
      { name: "Лосось", details: "400 г, до «Паста з лососем»" },
    ]);

    const salmon = (await shoppingList(testDb, NOW, olya)).need.find((i) => i.name === "Лосось")!;
    await removeItem(testDb, NOW, olya, salmon.id);
    await Promise.all([
      buyForRecipe(testDb, NOW, olya, pasta.id, { servings: 4, productIds: ids }),
      buyForRecipe(testDb, NOW, olya, pasta.id, { servings: 4, productIds: ids }),
    ]);
    expect(await waiting(olya)).toEqual([
      { name: "Вершки", details: "10%" },
      { name: "Лосось", details: "530 г, до «Паста з лососем»" },
    ]);
  });
});

describe("Помилка: порядок продуктів у рецепті", () => {
  it("рецепт показує продукти так, як їх записали, а не за id продукту", async () => {
    const { olya } = await couple();
    const lines = ["Картопля 1 кг", "Цибуля 1", "Яйця 1", "Борошно 2 ложки", "Сіль", "Олія 50 мл"];
    const draniki = await recipe(olya, "Деруни", 3, lines);
    const view = await recipeView(testDb, NOW, olya, draniki.id);
    expect(view.ingredients.map((i) => i.name)).toEqual(["Картопля", "Цибуля", "Яйця", "Борошно", "Сіль", "Олія"]);
  });
});
