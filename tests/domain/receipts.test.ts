import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { addReceipt, applyReceipt, receiptView, type AddResult } from "@/domain/receipts";
import { parseReceiptText } from "@/receipts/parse-atb";
import { resetDb, testDb } from "../helpers/db";
import { NOW, household, member, person } from "../helpers/people";
import { findInCatalog } from "@/domain/products/catalog";

// Знеособлений чек АТБ рядками, як їх дає PDF. Ціни, ПН і ФН вигадані.
const ROWS = readFileSync(path.resolve(import.meta.dirname, "../fixtures/atb-receipt.txt"), "utf8").trim().split("\n");

/** Той самий чек з іншим номером і зміненими рядками: наступний похід у той самий магазин. */
const nextReceipt = (number: string, replace: Record<string, string>) =>
  ROWS.map((row) => (row.startsWith("Чек №") ? `Чек № ${number}` : (replace[row] ?? row)));

const reviewId = (result: AddResult) => {
  if (result.state !== "review") throw new Error(`чек не дійшов до перевірки: ${result.state}`);
  return result.receiptId;
};

afterAll(() => testDb.$disconnect());

describe("T25. Читання чека", () => {
  it("усі позиції, знижка в ціні, рядок на межі сторінок один раз, сума зійшлась", () => {
    const receipt = parseReceiptText(ROWS);
    expect(receipt.lines.map((l) => [l.index, l.rawName, l.quantity, l.total])).toEqual([
      [1, "Молоко 2,5% 900г Яготинське", 2, 8380],
      [2, "Яйця 10шт С1", 1, 6250],
      // 74.90 мінус знижка 10.00 у наступному рядку чека.
      [3, "СИР К/М 9% 350Г", 1, 6490],
      [4, "Томати тепличні", 0.84, 7552],
      // На межі сторінок «5 Хліб…» надруковано двічі.
      [5, "Хліб 0.6кг Український", 1, 2840],
      [6, "БРЩ НАБ 500г", 1, 3290],
      [7, "Гель для прання 1л", 1, 14900],
      [8, "Губки 5шт кухонні", 1, 2490],
      [9, "Пакет майка", 1, 250],
    ]);
    expect(receipt.lines[4].barcode).toBe("4820000000055");
    expect(receipt.total).toBe(52442);
    expect(receipt.totalMatches).toBe(true);
    expect(receipt.fiscalKey).toBe("4000000001/1234");
    expect(receipt.purchasedAt).toBe("2026-12-15T18:42:10");
  });

  it("прибрали рядок — чек каже, що прочитаний не повністю, і екран перевірки це бачить", async () => {
    await resetDb();
    const torn = ROWS.filter((row) => row !== "28.40 А");
    const receipt = parseReceiptText(torn);
    expect(receipt.totalMatches).toBe(false);

    const olya = await person("Оля");
    const space = await household(olya);
    const me = await member(olya.userId, space.id);
    const view = await receiptView(testDb, NOW, me, reviewId(await addReceipt(testDb, NOW, me, receipt, "PDF")));
    expect(view.complete).toBe(false);
  });
});

describe("T26. Запамʼятав", () => {
  beforeEach(resetDb);

  async function olya() {
    const who = await person("Оля");
    const space = await household(who);
    return member(who.userId, space.id);
  }

  it("«СИР К/М» виправили на «Сир»: наступні чеки вже кажуть «Сир» і за штрихкодом, і за назвою", async () => {
    const me = await olya();
    const first = reviewId(await addReceipt(testDb, NOW, me, parseReceiptText(ROWS), "PDF"));
    const firstView = await receiptView(testDb, NOW, me, first);
    expect(firstView.questions.map((q) => q.printed)).toEqual(["СИР К/М", "БРЩ НАБ"]);
    const cheese = firstView.questions[0];
    expect(cheese.guesses.map((g) => g.name)).toContain("Сир");
    await applyReceipt(testDb, NOW, me, first, { off: [], answers: [{ lineId: cheese.lineId, name: "Сир" }] });

    // Магазин назвав інакше, штрихкод той самий.
    const byBarcode = nextReceipt("0001300", { "3 СИР К/М 9% 350Г": "3 СИР КИСЛОМ 9% 350Г" });
    const second = await receiptView(testDb, NOW, me, reviewId(await addReceipt(testDb, NOW, me, parseReceiptText(byBarcode), "PDF")));
    expect(second.home.map((l) => l.name)).toContain("Сир");
    expect(second.questions.map((q) => q.printed)).toEqual(["БРЩ НАБ"]);

    // Інша жирність, інший штрихкод, але назва в чеку та сама.
    const byName = nextReceipt("0001301", { "3 СИР К/М 9% 350Г": "3 СИР К/М 5% 350Г", "Штрих код 4820000000031": "Штрих код 4820000000999" });
    const third = await receiptView(testDb, NOW, me, reviewId(await addReceipt(testDb, NOW, me, parseReceiptText(byName), "PDF")));
    expect(third.home.map((l) => l.name)).toContain("Сир");
    expect(third.questions.map((q) => q.printed)).toEqual(["БРЩ НАБ"]);
  });

  it("той самий чек удруге не застосовується, навіть якщо спершу був PDF, а потім фото", async () => {
    const me = await olya();
    const parsed = parseReceiptText(ROWS);
    const id = reviewId(await addReceipt(testDb, NOW, me, parsed, "PDF"));
    await applyReceipt(testDb, NOW, me, id, { off: [], answers: [] });
    const milk = await testDb.pantryItem.findFirstOrThrow({ where: { spaceId: me.spaceId, product: { name: "Молоко" } } });

    // Фото дає той самий ФН і номер із QR-коду.
    expect(await addReceipt(testDb, NOW, me, { ...parsed, lines: parsed.lines.slice(0, 3) }, "PHOTO")).toEqual({ state: "already" });
    // Подвійне натискання «Покласти вдома» теж нічого не повторює.
    expect(await applyReceipt(testDb, NOW, me, id, { off: [], answers: [] })).toEqual({ state: "applied" });

    expect(await testDb.receipt.count({ where: { spaceId: me.spaceId } })).toBe(1);
    expect(await testDb.pantryItem.findFirstOrThrow({ where: { productId: milk.productId } })).toEqual(milk);
  });
});

describe("Знайдена помилка: чек губив секунди й частки секунди", () => {
  beforeEach(resetDb);

  it("молоко, додане в список у ту саму секунду, що й каса, чек закриває, а додане після походу лишає", async () => {
    const who = await person("Оля");
    const space = await household(who);
    const me = await member(who.userId, space.id);
    const product = async (name: string) =>
      testDb.product.create({ data: { spaceId: space.id, name, normalizedName: name.toLowerCase(), kind: findInCatalog(name)!.kind } });
    const [milk, bread] = [await product("Молоко"), await product("Хліб")];
    // Чек надруковано о 18:42:10 за Києвом, без часток секунди. Молоко додали о 18:42:10.5, хліб — уже після походу.
    const beforeTill = await testDb.shoppingItem.create({
      data: { spaceId: space.id, productId: milk.id, addedById: me.id, createdAt: new Date("2026-12-15T18:42:10.500+02:00") },
    });
    const afterTrip = await testDb.shoppingItem.create({
      data: { spaceId: space.id, productId: bread.id, addedById: me.id, createdAt: new Date("2026-12-15T18:55:00+02:00") },
    });

    const id = reviewId(await addReceipt(testDb, NOW, me, parseReceiptText(ROWS), "PDF"));
    await applyReceipt(testDb, new Date("2026-12-15T19:00:00+02:00"), me, id, { off: [], answers: [] });

    expect(await testDb.shoppingItem.findUniqueOrThrow({ where: { id: beforeTill.id } })).toMatchObject({
      boughtAt: new Date("2026-12-15T18:42:10+02:00"),
      boughtById: me.id,
    });
    expect((await testDb.shoppingItem.findUniqueOrThrow({ where: { id: afterTrip.id } })).boughtAt).toBeNull();
  });
});
