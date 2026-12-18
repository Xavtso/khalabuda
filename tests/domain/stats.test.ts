import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { leaveSpace, type Member } from "@/domain/members";
import { spaceStats, type Stats } from "@/domain/stats";
import { resetDb, testDb } from "../helpers/db";
import { failure, household, member, minutes, person } from "../helpers/people";

beforeEach(resetDb);
afterAll(() => testDb.$disconnect());

// Зараз вівторок, 15 грудня, 10:10 за Києвом. Тиждень почався в понеділок, 14 грудня, о 00:00 за Києвом,
// тобто в неділю о 22:00 UTC: хто рахує за UTC, загубить дію о 00:10 понеділка.
const NOW = minutes(10);
const at = (local: string) => new Date(`${local}:00+02:00`);

/** Хто скільки чого зробив: імʼя → чотири показники. */
const table = (stats: Stats) => Object.fromEntries(stats.people.map((p) => [p.name, p.counts]));

async function setUp() {
  const [taras, olya, solomiia, ihor] = [await person("Тарас"), await person("Оля"), await person("Соломія"), await person("Ігор")];
  const space = await household(taras, [
    { ...olya, plaid: "BLUE" },
    { ...solomiia, plaid: "GREEN" },
    { ...ihor, plaid: "AMBER" },
  ]);
  const p = {
    Тарас: await member(taras.userId, space.id),
    Оля: await member(olya.userId, space.id),
    Соломія: await member(solomiia.userId, space.id),
    Ігор: await member(ihor.userId, space.id),
  };
  const spaceId = space.id;
  const bread = await testDb.product.create({ data: { spaceId, name: "Хліб", normalizedName: "хліб", kind: "BREAD" } });

  const buy = (who: Member, when: string) =>
    testDb.shoppingItem.create({ data: { spaceId, productId: bread.id, addedById: who.id, boughtById: who.id, boughtAt: at(when) } });

  const task = (author: Member, doer: Member, status: "DONE" | "CANCELLED" | "SUBMITTED", when: string, reward: string | null = null, seriesId?: string) =>
    testDb.task.create({
      data: { spaceId, createdById: author.id, assigneeId: doer.id, title: "Справа", status, reward, completedAt: status === "CANCELLED" ? null : at(when), seriesId },
    });

  let meal = 0;
  const cook = (who: Member | null, when: string | null, kind: "RECIPE" | "ORDER" = "RECIPE") =>
    testDb.mealPlan.create({
      data: { spaceId, date: new Date(Date.UTC(2026, 10, 1 + meal++)), meal: "DINNER", kind, text: "Вечеря", cookId: who?.id, cookedAt: when ? at(when) : null },
    });

  const plan = (author: Member, created: string, guests: Member[], surprise?: { ends: string }) =>
    testDb.event.create({
      data: {
        spaceId,
        createdById: author.id,
        title: "План",
        startsAt: at(surprise?.ends ?? "2026-12-19T18:00"),
        endsAt: at(surprise?.ends ?? "2026-12-19T20:00"),
        visibility: surprise ? "BUSY" : "FULL",
        createdAt: at(created),
        members: { create: guests.map((g) => ({ membershipId: g.id, attends: true })) },
      },
    });

  return { p, spaceId, buy, task, cook, plan };
}

describe("T28. На пальцях", () => {
  it("чотири показники за тиждень, місяць і пів року збігаються з порахованими вручну", async () => {
    const { p, spaceId, buy, task, cook, plan } = await setUp();
    const { Тарас, Оля, Соломія, Ігор } = p;

    // Магазин. Тарас: 18:00 і 18:40 — пауза 40 хв, один похід; 20:10 — пауза 90 хв, другий. Разом 2.
    await buy(Тарас, "2026-12-14T18:00");
    await buy(Тарас, "2026-12-14T18:40");
    await buy(Тарас, "2026-12-14T20:10");
    await buy(Оля, "2026-12-15T09:15"); // Оля: 1
    await buy(Ігор, "2026-12-14T11:00"); // Ігор: 1, потім вийде
    await buy(Оля, "2026-07-01T10:00"); // перше липня: лише в «пів року», це липень–грудень

    // Просьби. Нагорода «цьом» двічі, «кава» тричі — переможе кава.
    await task(Оля, Тарас, "DONE", "2026-12-14T12:00", "цьом"); // Тарас: 1
    await task(Тарас, Оля, "DONE", "2026-12-15T09:00", "цьом"); // Оля: 1
    await task(Оля, Оля, "DONE", "2026-12-14T13:00"); // своя справа: не просьба
    await task(Тарас, Соломія, "CANCELLED", "2026-12-14T14:00", "цьом"); // скасована: ні справи, ні нагороди
    await task(Тарас, Оля, "SUBMITTED", "2026-12-15T08:00", "цьом"); // Тарас ще не підтвердив
    await task(Оля, Ігор, "DONE", "2026-12-14T10:00", "кава"); // Ігор: 1
    await task(Ігор, Тарас, "DONE", "2026-12-15T08:30", "кава"); // автор потім вийде, а справа лишається Тарасові: 2
    await task(Тарас, Соломія, "DONE", "2026-12-13T23:50", "кава"); // неділя, 23:50: це ще минулий тиждень

    // Черга Олі на двох. Її власний хід теж рахується: справа з черги, а не своя.
    const series = await testDb.taskSeries.create({
      data: { spaceId, createdById: Оля.id, title: "Сміття", freq: "DAILY", startDate: new Date("2026-12-01") },
    });
    await task(Оля, Оля, "DONE", "2026-12-14T08:00", null, series.id); // Оля: 2
    await task(Оля, Соломія, "DONE", "2026-12-14T19:00", "кава", series.id); // Соломія: 1

    // Кухня.
    await cook(Соломія, "2026-12-14T00:10"); // понеділок, 00:10: уже цей тиждень. Соломія: 1
    await cook(Оля, "2026-12-14T19:00"); // Оля: 1
    await cook(Тарас, null); // ще не приготували
    await cook(null, "2026-12-14T20:00", "ORDER"); // замовили: кухаря немає
    await cook(Тарас, "2026-11-30T23:30"); // листопад: лише в «пів року»

    // Спільні плани.
    await plan(Оля, "2026-12-14T09:00", [Оля, Тарас]); // Оля: 1
    await plan(Тарас, "2026-12-14T10:00", [Тарас, Соломія], { ends: "2026-12-18T21:00" }); // сюрприз у пʼятницю: ще не минув
    await plan(Тарас, "2026-12-14T11:00", [Тарас, Соломія], { ends: "2026-12-14T21:00" }); // сюрприз минув: Тарас 1
    await plan(Соломія, "2026-12-14T12:00", [Соломія]); // сама: не спільний

    await leaveSpace(testDb, minutes(5), Ігор);

    const olya = await member(Оля.userId, spaceId);
    const week = await spaceStats(testDb, NOW, olya, "week");
    expect(table(week)).toEqual({
      Тарас: { shop: 2, requests: 2, cooking: 0, plans: 1 },
      Оля: { shop: 1, requests: 2, cooking: 1, plans: 1 },
      Соломія: { shop: 0, requests: 1, cooking: 1, plans: 0 },
      Ігор: { shop: 1, requests: 1, cooking: 0, plans: 0 },
    });
    expect(week.total).toBe(5 + 5 + 2 + 2);
    expect(week.people.map((x) => [x.name, x.total, x.isMe])).toEqual([
      ["Тарас", 5, false],
      ["Оля", 5, true],
      ["Соломія", 2, false],
      ["Ігор", 2, false],
    ]);
    // Ігор вийшов: клітинки немає, але зроблене лишилось за ним.
    expect(week.people.find((x) => x.name === "Ігор")?.plaid).toBeNull();
    expect(week.prize).toEqual({ text: "кава", times: 3 });
    expect(week.title).toBe("за цей тиждень");

    // Грудень: ще недільна просьба Соломії.
    const month = await spaceStats(testDb, NOW, olya, "month");
    expect(table(month).Соломія).toEqual({ shop: 0, requests: 2, cooking: 1, plans: 0 });
    expect(month.total).toBe(15);
    expect(month.title).toBe("за грудень");

    // Липень–грудень: ще листопадова вечеря Тараса й липнева покупка Олі.
    const half = await spaceStats(testDb, NOW, olya, "half");
    expect(table(half).Тарас).toEqual({ shop: 2, requests: 2, cooking: 1, plans: 1 });
    expect(table(half).Оля.shop).toBe(2);
    expect(half.total).toBe(17);
  });

  it("покупка за годину до тижня тягне за собою похід у минулий тиждень", async () => {
    const { p, spaceId, buy } = await setUp();
    // 23:30 неділі й 00:20 понеділка — один похід, і почався він у неділю.
    await buy(p.Тарас, "2026-12-13T23:30");
    await buy(p.Тарас, "2026-12-14T00:20");
    await buy(p.Оля, "2026-12-14T00:20");
    const stats = await spaceStats(testDb, NOW, await member(p.Оля.userId, spaceId), "week");
    expect(table(stats).Тарас.shop).toBe(0);
    expect(table(stats).Оля.shop).toBe(1);
  });

  it("вимкнули статистику: її немає ні в кого", async () => {
    const { p, spaceId } = await setUp();
    await testDb.space.update({ where: { id: spaceId }, data: { statsEnabled: false } });
    for (const who of [p.Тарас, p.Оля, p.Соломія]) {
      expect(await failure(spaceStats(testDb, NOW, await member(who.userId, spaceId), "week"))).toBe("not_found");
    }
  });
});
