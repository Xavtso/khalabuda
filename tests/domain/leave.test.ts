import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { changePlaid, leaveSpace } from "@/domain/members";
import { resetDb, testDb } from "../helpers/db";
import { failure, household, member, minutes, person } from "../helpers/people";

beforeEach(resetDb);
afterAll(() => testDb.$disconnect());

describe("T4. Вихід", () => {
  it("Оля виходить із відкритою просьбою і єдиною роллю OWNER", async () => {
    const [olya, solomiia, taras] = [await person("Оля"), await person("Соломія"), await person("Тарас")];
    // Соломія зайшла раніше за Тараса, але вона дитина: OWNER має перейти до найстаршого дорослого.
    const space = await household(olya, [
      { ...solomiia, plaid: "GREEN", role: "CHILD" },
      { ...taras, plaid: "BLUE" },
    ]);
    const o = await member(olya.userId, space.id);
    const t = await member(taras.userId, space.id);

    const request = await testDb.task.create({
      data: { spaceId: space.id, createdById: t.id, assigneeId: o.id, title: "Полагодити кран", status: "REQUESTED", reward: "цьом" },
    });
    const done = await testDb.task.create({
      data: { spaceId: space.id, createdById: t.id, assigneeId: o.id, title: "Помити вікна", status: "DONE", completedAt: minutes(5) },
    });

    await leaveSpace(testDb, minutes(10), o);

    const after = await testDb.task.findUniqueOrThrow({ where: { id: request.id } });
    expect(after).toMatchObject({ status: "OPEN", assigneeId: null, reward: "цьом" });

    expect(await failure(member(olya.userId, space.id))).toBe("not_found");
    expect(await testDb.membership.findUniqueOrThrow({ where: { id: o.id } })).toMatchObject({ plaid: null, leftAt: minutes(10) });

    expect((await member(taras.userId, space.id)).role).toBe("OWNER");
    expect((await member(solomiia.userId, space.id)).role).toBe("CHILD");

    // Клітинка Олі вільна.
    await changePlaid(testDb, minutes(11), await member(taras.userId, space.id), "RED");

    expect(await testDb.task.findUniqueOrThrow({ where: { id: done.id } })).toMatchObject({ status: "DONE", assigneeId: o.id });
  });
});
