import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Member } from "@/domain/members";
import { buyWeek, fillWeek, menuWeek, setCook, setPlan, spinWheel, undoFill, type ChosenKind } from "@/domain/menu";
import { putProduct, type PutInput } from "@/domain/pantry";
import { createRecipe } from "@/domain/recipes";
import { parseIngredient } from "@/domain/recipes/ingredients";
import { addItem, shoppingList } from "@/domain/shopping";
import { resetDb, testDb } from "../helpers/db";
import { NOW, household, member, person } from "../helpers/people";

beforeEach(resetDb);
afterAll(() => testDb.$disconnect());

async function family() {
  const [olya, taras, solomiia] = [await person("Оля"), await person("Тарас"), await person("Соломія")];
  const space = await household(olya, [
    { ...taras, plaid: "BLUE" },
    { ...solomiia, plaid: "GREEN" },
  ]);
  return {
    olya: await member(olya.userId, space.id),
    taras: await member(taras.userId, space.id),
    solomiia: await member(solomiia.userId, space.id),
  };
}

async function put(who: Member, name: string, extra: Partial<PutInput> = {}) {
  return putProduct(testDb, NOW, who, { name, place: "FRIDGE", level: "HAVE", eatDays: null, note: null, ...extra });
}

async function recipe(who: Member, title: string, lines: string[], servings = 2) {
  return createRecipe(testDb, NOW, who, {
    id: randomUUID(),
    title,
    minutes: null,
    origin: null,
    steps: null,
    servings,
    ingredients: lines.map((line) => parseIngredient(line)!),
    cover: null,
    photos: [],
    sourceUrl: null,
  });
}

const plan = (who: Member, date: string, meal: "BREAKFAST" | "LUNCH" | "DINNER", kind: ChosenKind, recipeId: string | null = null) =>
  setPlan(testDb, NOW, who, { date, meal, kind, recipeId });

/** Меню тижня як є в базі: усе, що могло б змінитись. */
async function snapshot() {
  const rows = await testDb.mealPlan.findMany({ orderBy: [{ date: "asc" }, { meal: "asc" }] });
  return rows.map(({ id, date, meal, kind, recipeId, cookId, chosenBy, cookedAt, servings, text }) => ({
    id,
    date: date.toISOString().slice(0, 10),
    meal,
    kind,
    recipeId,
    cookId,
    chosenBy,
    cookedAt,
    servings,
    text,
  }));
}

describe("T20. Докупити на тиждень", () => {
  it("однакові одиниці додаються, різні окремо; минуле, замовлення, залишки, вдома й у покупках не рахуються", async () => {
    const { olya, taras } = await family();
    await put(olya, "Макарони", { place: "SHELF" });
    await put(olya, "Курка");
    await addItem(testDb, NOW, olya, { id: randomUUID(), name: "Борошно", amount: null, unit: null, details: null, brand: null, priority: "NEED", photo: null });

    const pasta = await recipe(taras, "Паста з лососем", ["Лосось 400 г", "Вершки 200 мл", "Макарони 300 г"]);
    const chicken = await recipe(taras, "Курка у вершках", ["Курка 500 г", "Вершки 300 мл"]);
    const omelette = await recipe(olya, "Омлет", ["Яйця 2"]);
    const sponge = await recipe(olya, "Бісквіт", ["Яйця 100 г", "Борошно 200 г"]);
    const borsch = await recipe(olya, "Борщ", ["Буряк 2 шт"]);
    const pizza = await recipe(olya, "Піца", ["Моцарела 200 г"]);
    const stew = await recipe(olya, "Рагу", ["Кабачок 1 шт"]);

    await plan(olya, "2026-12-16", "DINNER", "RECIPE", pasta.id);
    await plan(olya, "2026-12-17", "DINNER", "RECIPE", chicken.id);
    await plan(olya, "2026-12-18", "BREAKFAST", "RECIPE", omelette.id);
    await plan(olya, "2026-12-19", "LUNCH", "RECIPE", sponge.id);
    // Учорашній борщ уже зʼїли: на нього нічого не купуємо.
    await testDb.mealPlan.create({ data: { spaceId: olya.spaceId, date: new Date("2026-12-14T00:00:00Z"), meal: "DINNER", recipeId: borsch.id } });
    // Піцу хотіли готувати, а потім вирішили замовити; рагу — доїсти вчорашнє.
    await plan(olya, "2026-12-20", "DINNER", "RECIPE", pizza.id);
    await plan(olya, "2026-12-20", "DINNER", "ORDER", pizza.id);
    await plan(olya, "2026-12-21", "DINNER", "RECIPE", stew.id);
    await plan(olya, "2026-12-21", "DINNER", "LEFTOVERS", stew.id);

    const need = (await menuWeek(testDb, NOW, olya, "DINNER")).need;
    expect(need.map(({ name, amount, unit }) => ({ name, amount, unit }))).toEqual([
      { name: "Лосось", amount: 400, unit: "г" },
      { name: "Вершки", amount: 500, unit: "мл" },
      { name: "Яйця", amount: 2, unit: "шт" },
      { name: "Яйця", amount: 100, unit: "г" },
    ]);

    // У покупках на продукт один рядок: обидві кількості яєць ідуть у деталі.
    await buyWeek(testDb, NOW, olya, [...new Set(need.map((n) => n.productId))]);
    const items = (await shoppingList(testDb, NOW, olya)).need.map((i) => [i.name, i.details]);
    expect(items).toEqual(
      expect.arrayContaining([
        ["Лосось", "400 г, до «Паста з лососем»"],
        ["Вершки", "500 мл, до меню"],
        ["Яйця", "2 шт, 100 г, до меню"],
      ]),
    );
    expect(items.filter(([name]) => name === "Яйця")).toHaveLength(1);
  });
});

describe("T21. «Заповнити»", () => {
  it("лише порожні дні й лише те, для чого все є; сирники першими; бракує страв — день порожній; «Повернути» точно", async () => {
    const { olya, taras } = await family();
    for (const name of ["Борошно", "Картопля", "Цибуля", "Яйця"]) await put(olya, name);
    // Сиру лишилось два дні.
    await put(olya, "Сир кисломолочний", { eatDays: 2 });

    const varenyky = await recipe(olya, "Вареники", ["Борошно 500 г", "Картопля 1 кг"]);
    const deruny = await recipe(olya, "Деруни", ["Картопля 1 кг", "Цибуля 1 шт"]);
    const syrnyky = await recipe(olya, "Сирники", ["Сир кисломолочний 500 г", "Борошно 3 ложки"]);
    const omelette = await recipe(olya, "Омлет", ["Яйця 3"]);
    await recipe(olya, "Паста з лососем", ["Лосось 400 г", "Борошно 100 г"]);

    // Зайняті дні: омлет із кухаркою, замовлення, залишки.
    await plan(olya, "2026-12-15", "DINNER", "RECIPE", omelette.id);
    await setCook(testDb, NOW, olya, { date: "2026-12-15", meal: "DINNER", cookId: taras.id });
    await plan(olya, "2026-12-17", "DINNER", "ORDER");
    await plan(olya, "2026-12-19", "DINNER", "LEFTOVERS");
    // Сніданок того ж тижня «Заповнити» вечері не чіпає.
    await plan(olya, "2026-12-16", "BREAKFAST", "RECIPE", varenyky.id);
    const before = await snapshot();

    const result = await fillWeek(testDb, NOW, olya, "DINNER");

    const after = await snapshot();
    const dinners = Object.fromEntries(after.filter((p) => p.meal === "DINNER").map((p) => [p.date, p.recipeId ?? p.kind]));
    expect(dinners).toEqual({
      "2026-12-15": omelette.id,
      "2026-12-16": syrnyky.id,
      "2026-12-17": "ORDER",
      "2026-12-18": varenyky.id,
      "2026-12-19": "LEFTOVERS",
      "2026-12-20": deruny.id,
    });
    expect(result.empty).toBe(1);
    // Те, що вже було, лишилось до байта.
    expect(after.filter((p) => before.some((b) => b.id === p.id))).toEqual(before);

    await undoFill(testDb, NOW, olya, result.filled);
    expect(await snapshot()).toEqual(before);
  });
});

describe("T22. Колесо", () => {
  it("два одночасні натискання дають один результат в обох", async () => {
    const { olya, taras } = await family();
    const input = { date: "2026-12-15", meal: "DINNER", attempt: 1, participantIds: [olya.id, taras.id], includeOrder: false };

    // Кожен виклик «випадково» вибрав би іншого: без захисту результати розійшлися б.
    const [first, second] = await Promise.all([
      spinWheel(testDb, NOW, olya, input, () => 0),
      spinWheel(testDb, NOW, taras, input, () => 1),
    ]);

    expect(second).toEqual(first);
    expect(await testDb.wheelSpin.count()).toBe(1);
    const dinner = await testDb.mealPlan.findFirstOrThrow({ where: { meal: "DINNER" } });
    expect(dinner.cookId).toBe(first.winnerId);
  });

  it("переможець завжди з вибраних", async () => {
    const { olya, taras, solomiia } = await family();
    const winners = [];
    for (const [i, choice] of [0, 1, 2].entries()) {
      const spin = await spinWheel(
        testDb,
        NOW,
        olya,
        { date: "2026-12-16", meal: "DINNER", attempt: i + 1, participantIds: [taras.id, solomiia.id], includeOrder: true },
        () => choice,
      );
      winners.push(spin.winnerId);
    }
    expect(winners).toEqual([taras.id, solomiia.id, null]);
    expect(winners).not.toContain(olya.id);
    // Останнім випало «замовляємо»: готувати нікому.
    const dinner = await testDb.mealPlan.findFirstOrThrow({ where: { meal: "DINNER" } });
    expect([dinner.kind, dinner.cookId]).toEqual(["ORDER", null]);
  });
});
