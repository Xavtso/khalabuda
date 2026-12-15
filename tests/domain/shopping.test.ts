import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Member } from "@/domain/members";
import { addItem, setBought, shoppingList, type ItemInput } from "@/domain/shopping";
import { dateFromDb, dateToDb } from "@/domain/time";
import { resetDb, testDb } from "../helpers/db";
import { NOW, household, member, person } from "../helpers/people";

beforeEach(resetDb);
afterAll(() => testDb.$disconnect());

async function couple() {
  const [olya, taras] = [await person("Оля"), await person("Тарас")];
  const space = await household(olya, [{ ...taras, plaid: "BLUE" }]);
  return { olya: await member(olya.userId, space.id), taras: await member(taras.userId, space.id) };
}

const plain: Omit<ItemInput, "name"> = { amount: null, unit: null, details: null, brand: null, priority: "NEED" };

async function add(who: Member, name: string) {
  const { item } = await addItem(testDb, NOW, who, { ...plain, id: randomUUID(), name });
  return item;
}

async function pantry(productId: string) {
  const row = await testDb.pantryItem.findUnique({ where: { productId } });
  return row && { level: row.level, acquiredAt: dateFromDb(row.acquiredAt) };
}

async function list(who: Member) {
  const view = await shoppingList(testDb, NOW, who);
  return { need: view.need.map((i) => i.name), cart: view.cart.map((i) => i.name) };
}

describe("T8. Купив і повернув", () => {
  it("запаси після покупки й після «Повернути» такі, як були", async () => {
    const { olya } = await couple();
    const milk = await add(olya, "Молоко");
    const bread = await add(olya, "Хліб");
    const powder = await add(olya, "Порошок");
    await testDb.pantryItem.create({
      data: { productId: milk.productId, spaceId: olya.spaceId, level: "LOW", place: "FRIDGE", acquiredAt: dateToDb("2026-12-10") },
    });

    for (const item of [milk, bread, powder]) expect(await setBought(testDb, NOW, olya, item.id, true)).toEqual({ state: "bought" });
    expect(await list(olya)).toEqual({ need: [], cart: ["Молоко", "Хліб", "Порошок"] });

    const bought = [
      { item: milk, pantry: { level: "HAVE", acquiredAt: "2026-12-15" }, back: { level: "LOW", acquiredAt: "2026-12-10" } },
      { item: bread, pantry: { level: "HAVE", acquiredAt: "2026-12-15" }, back: null },
      { item: powder, pantry: null, back: null },
    ];
    for (const row of bought) expect(await pantry(row.item.productId)).toEqual(row.pantry);

    for (const row of bought) await setBought(testDb, NOW, olya, row.item.id, false);
    for (const row of bought) expect(await pantry(row.item.productId)).toEqual(row.back);
    expect(await list(olya)).toEqual({ need: ["Молоко", "Хліб", "Порошок"], cart: [] });
  });
});

describe("T9. Двоє біля однієї полиці", () => {
  it("одночасне «куплено»: одна покупка, другий бачить, хто купив", async () => {
    const { olya, taras } = await couple();
    const butter = await add(olya, "Масло");

    const [byOlya, byTaras] = await Promise.all([
      setBought(testDb, NOW, olya, butter.id, true),
      setBought(testDb, NOW, taras, butter.id, true),
    ]);

    const states = [byOlya.state, byTaras.state].sort();
    expect(states).toEqual(["already", "bought"]);
    const row = await testDb.shoppingItem.findUniqueOrThrow({ where: { id: butter.id } });
    const buyer = byOlya.state === "bought" ? olya : taras;
    const other = byOlya.state === "bought" ? byTaras : byOlya;
    expect(row.boughtById).toBe(buyer.id);
    expect(other).toEqual({ state: "already", by: { id: buyer.id, name: buyer.id === olya.id ? "Оля" : "Тарас", plaid: buyer.plaid } });
    // Друга позначка не переписала запис про те, що було в запасах до покупки.
    expect(row.pantryBefore).toEqual({ absent: true });
    expect(await testDb.shoppingItem.count()).toBe(1);
  });
});
