import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { acceptInvite, createInvite, previewInvite } from "@/domain/invites";
import { addDays } from "@/domain/time";
import { resetDb, testDb } from "../helpers/db";
import { NOW, failure, household, member, minutes, person } from "../helpers/people";

beforeEach(resetDb);
afterAll(() => testDb.$disconnect());

describe("T3. Запрошення", () => {
  it("двоє одночасно відкривають одне посилання: вступає рівно один", async () => {
    const olya = await person("Оля");
    const space = await household(olya);
    const { token } = await createInvite(testDb, NOW, await member(olya.userId, space.id));
    const [taras, solomiia] = [await person("Тарас"), await person("Соломія")];

    const results = await Promise.allSettled([
      acceptInvite(testDb, minutes(1), taras, { token, plaid: "BLUE" }),
      acceptInvite(testDb, minutes(1), solomiia, { token, plaid: "GREEN" }),
    ]);

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const lost = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(lost.reason.code).toBe("not_found");
    expect(await testDb.membership.count({ where: { spaceId: space.id, leftAt: null } })).toBe(2);
  });

  it("прострочене й використане посилання не працюють", async () => {
    const olya = await person("Оля");
    const space = await household(olya);
    const owner = await member(olya.userId, space.id);

    const old = await createInvite(testDb, NOW, owner);
    const taras = await person("Тарас");
    expect(await failure(previewInvite(testDb, addDays(NOW, 7), taras, old.token))).toBe("not_found");
    expect(await failure(acceptInvite(testDb, addDays(NOW, 7), taras, { token: old.token, plaid: "BLUE" }))).toBe("not_found");
    // За мить до кінця сьомого дня ще діє.
    await expect(acceptInvite(testDb, minutes(7 * 24 * 60 - 1), taras, { token: old.token, plaid: "BLUE" })).resolves.toEqual({ spaceId: space.id });

    const solomiia = await person("Соломія");
    expect(await failure(previewInvite(testDb, minutes(1), solomiia, old.token))).toBe("not_found");
    expect(await failure(acceptInvite(testDb, minutes(1), solomiia, { token: old.token, plaid: "GREEN" }))).toBe("not_found");
  });

  it("зайнята клітинка: 409, і з іншою вступ проходить", async () => {
    const olya = await person("Оля");
    const space = await household(olya);
    const { token } = await createInvite(testDb, NOW, await member(olya.userId, space.id));
    const taras = await person("Тарас");

    const preview = await previewInvite(testDb, minutes(1), taras, token);
    expect(preview.freePlaids).not.toContain("RED");
    expect(await failure(acceptInvite(testDb, minutes(1), taras, { token, plaid: "RED" }))).toBe("conflict");

    await expect(acceptInvite(testDb, minutes(2), taras, { token, plaid: "BLUE" })).resolves.toEqual({ spaceId: space.id });
    expect((await member(taras.userId, space.id)).plaid).toBe("BLUE");
  });

  it("дитина не запрошує", async () => {
    const [olya, solomiia] = [await person("Оля"), await person("Соломія")];
    const space = await household(olya, [{ ...solomiia, plaid: "GREEN", role: "CHILD" }]);
    expect(await failure(createInvite(testDb, NOW, await member(solomiia.userId, space.id)))).toBe("forbidden");
  });
});
