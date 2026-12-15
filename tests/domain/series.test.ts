import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Member } from "@/domain/members";
import { leaveSpace } from "@/domain/members";
import { answerInvite, answerSwap, askSwap, createSeries, seriesView, swapAsks } from "@/domain/series";
import { act, homeTasks } from "@/domain/tasks";
import { dateFromDb } from "@/domain/time";
import { resetDb, testDb } from "../helpers/db";
import { failure, household, member, person } from "../helpers/people";

beforeEach(resetDb);
afterAll(() => testDb.$disconnect());

type Name = "Тарас" | "Оля" | "Соломія";

/** «18.12» → момент того дня о 20:00 за Києвом. Січень–березень уже 2027-го. */
function at(day: string, time = "20:00"): Date {
  const [d, m] = day.split(".").map(Number);
  const year = m === 12 ? 2026 : 2027;
  return new Date(`${year}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}T${time}:00+02:00`);
}

/** Тарас заводить чергу; решта погоджується одразу, якщо не сказано інакше. */
async function queue(names: Name[], opts: { start?: Date; monthly?: boolean; silent?: Name[] } = {}) {
  const [taras, olya, solomiia] = [await person("Тарас"), await person("Оля"), await person("Соломія")];
  const space = await household(taras, [
    { ...olya, plaid: "BLUE" },
    { ...solomiia, plaid: "GREEN", role: "CHILD" },
  ]);
  const people: Record<Name, Member> = {
    Тарас: await member(taras.userId, space.id),
    Оля: await member(olya.userId, space.id),
    Соломія: await member(solomiia.userId, space.id),
  };
  const start = opts.start ?? at("13.12", "12:00");
  const id = randomUUID();
  await createSeries(testDb, start, people.Тарас, {
    id,
    title: "Винести сміття",
    freq: opts.monthly ? "MONTHLY" : "WEEKLY",
    weekdays: opts.monthly ? [] : [2, 5],
    reward: null,
    queue: names.map((n) => people[n].id),
  });
  for (const n of names) if (n !== "Тарас" && !opts.silent?.includes(n)) await answerInvite(testDb, start, people[n], id, true);
  return { id, people };
}

const nameOf = async (membershipId: string | null) =>
  membershipId ? (await testDb.membership.findUniqueOrThrow({ where: { id: membershipId }, include: { user: true } })).user.displayName : "нікого";

/** Відкрита справа серії і її людина. */
async function openTask(seriesId: string) {
  const task = await testDb.task.findFirstOrThrow({ where: { seriesId, status: { in: ["OPEN", "ACCEPTED"] } } });
  return { task, who: await nameOf(task.assigneeId) };
}

/** Чия черга зараз натискає «Зроблено» того дня. */
async function doneOn(seriesId: string, people: Record<Name, Member>, day: string) {
  const { task, who } = await openTask(seriesId);
  await act(testDb, at(day), people[who as Name], task.id, "done");
}

/** Усі справи серії по порядку: «15.12 Тарас, 18.12 Оля». */
async function history(seriesId: string) {
  const tasks = await testDb.task.findMany({ where: { seriesId, status: { not: "CANCELLED" } }, orderBy: { dueDate: "asc" } });
  const rows = [];
  for (const t of tasks) {
    const [, m, d] = dateFromDb(t.dueDate!).split("-");
    rows.push(`${d}.${m} ${await nameOf(t.assigneeId)}`);
  }
  return rows.join(", ");
}

async function swap(seriesId: string, people: Record<Name, Member>, agree = true) {
  const { task } = await openTask(seriesId);
  await askSwap(testDb, at("14.12", "09:00"), people.Тарас, task.id);
  await answerSwap(testDb, at("14.12", "09:05"), people.Оля, task.id, agree);
}

describe("T10. Чия черга", () => {
  const cases: { name: string; queue: Name[]; swap?: boolean; monthly?: boolean; done: string[]; expected: string }[] = [
    {
      name: "усі вчасно",
      queue: ["Тарас", "Оля", "Соломія"],
      done: ["15.12", "18.12", "22.12"],
      expected: "15.12 Тарас, 18.12 Оля, 22.12 Соломія, 25.12 Тарас",
    },
    {
      name: "Оля зробила свою в неділю 20.12",
      queue: ["Тарас", "Оля", "Соломія"],
      done: ["15.12", "20.12"],
      expected: "15.12 Тарас, 18.12 Оля, 22.12 Соломія",
    },
    {
      name: "Тарас зробив свою аж у пʼятницю 18.12",
      queue: ["Тарас", "Оля", "Соломія"],
      done: ["18.12", "22.12"],
      expected: "15.12 Тарас, 22.12 Оля, 25.12 Соломія",
    },
    {
      name: "Тарас зробив наперед, 14.12",
      queue: ["Тарас", "Оля", "Соломія"],
      done: ["14.12"],
      expected: "15.12 Тарас, 18.12 Оля",
    },
    {
      name: "15.12 Тарас помінявся з Олею",
      queue: ["Тарас", "Оля", "Соломія"],
      swap: true,
      done: ["15.12", "18.12", "22.12"],
      expected: "15.12 Оля, 18.12 Тарас, 22.12 Соломія, 25.12 Тарас",
    },
    {
      name: "удвох, Тарас помінявся з Олею",
      queue: ["Тарас", "Оля"],
      swap: true,
      done: ["15.12", "18.12", "22.12"],
      expected: "15.12 Оля, 18.12 Тарас, 22.12 Тарас, 25.12 Оля",
    },
    {
      name: "щомісяця 31-го, удвох",
      queue: ["Тарас", "Оля"],
      monthly: true,
      done: ["31.12", "31.01", "28.02"],
      expected: "31.12 Тарас, 31.01 Оля, 28.02 Тарас, 31.03 Оля",
    },
  ];

  it.each(cases)("$name", async (c) => {
    const { id, people } = await queue(c.queue, c.monthly ? { start: at("31.12", "09:00"), monthly: true } : {});
    if (c.swap) await swap(id, people);
    for (const day of c.done) await doneOn(id, people, day);
    expect(await history(id)).toBe(c.expected);
  });
});

describe("T11. Обмін днем", () => {
  it("поки Оля не погодилась, справа Тарасова", async () => {
    const { id, people } = await queue(["Тарас", "Оля", "Соломія"]);
    const { task } = await openTask(id);
    await askSwap(testDb, at("14.12", "09:00"), people.Тарас, task.id);

    expect((await openTask(id)).who).toBe("Тарас");
    const tarasHome = await homeTasks(testDb, at("15.12", "09:00"), people.Тарас);
    expect(tarasHome.mine.map((t) => t.title)).toEqual(["Винести сміття"]);
    expect(await swapAsks(testDb, at("14.12", "09:01"), people.Оля)).toMatchObject([{ taskId: task.id, from: { name: "Тарас" }, take: "завтра", give: "пт 18" }]);
    // Чужу справу без згоди не зробиш.
    expect(await failure(act(testDb, at("15.12"), people.Оля, task.id, "done"))).toBe("conflict");
  });

  it("погодилась: черга на екрані вже з обміном, і він стається", async () => {
    const { id, people } = await queue(["Тарас", "Оля", "Соломія"]);
    await swap(id, people);
    const view = await seriesView(testDb, at("14.12", "10:00"), people.Тарас, id);
    expect(view.upcoming.map((r) => `${r.date.slice(8)}.${r.date.slice(5, 7)} ${r.person?.name}`).join(", ")).toBe(
      "15.12 Оля, 18.12 Тарас, 22.12 Соломія, 25.12 Тарас",
    );
    for (const day of ["15.12", "18.12", "22.12"]) await doneOn(id, people, day);
    expect(await history(id)).toBe("15.12 Оля, 18.12 Тарас, 22.12 Соломія, 25.12 Тарас");
  });

  it("відмовилась: нічого не змінилось", async () => {
    const { id, people } = await queue(["Тарас", "Оля", "Соломія"]);
    await swap(id, people, false);
    expect(await swapAsks(testDb, at("14.12", "10:00"), people.Оля)).toEqual([]);
    for (const day of ["15.12", "18.12", "22.12"]) await doneOn(id, people, day);
    expect(await history(id)).toBe("15.12 Тарас, 18.12 Оля, 22.12 Соломія, 25.12 Тарас");
  });

  it("Оля вийшла з халабуди до свого дня: обмін скасовано", async () => {
    const { id, people } = await queue(["Тарас", "Оля", "Соломія"]);
    await swap(id, people);
    await leaveSpace(testDb, at("14.12", "12:00"), people.Оля);

    expect((await openTask(id)).who).toBe("Тарас");
    await doneOn(id, people, "15.12");
    expect(await history(id)).toBe("15.12 Тарас, 18.12 Соломія");
  });
});

describe("T12. Подвійне «Зроблено»", () => {
  it("два одночасні натискання: одна наступна справа, черга зсунулась на одного", async () => {
    const { id, people } = await queue(["Тарас", "Оля", "Соломія"]);
    const { task } = await openTask(id);

    const results = await Promise.allSettled([
      act(testDb, at("15.12"), people.Тарас, task.id, "done"),
      act(testDb, at("15.12"), people.Тарас, task.id, "done"),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await history(id)).toBe("15.12 Тарас, 18.12 Оля");
  });
});

describe("T13. Хто не погодився", () => {
  it("Соломію пропускаємо, доки не відповість; погодилась посеред циклу — стає на своє місце", async () => {
    const { id, people } = await queue(["Тарас", "Оля", "Соломія"], { silent: ["Соломія"] });

    for (const day of ["15.12", "18.12"]) await doneOn(id, people, day);
    expect(await history(id)).toBe("15.12 Тарас, 18.12 Оля, 22.12 Тарас");

    await answerInvite(testDb, at("19.12", "11:00"), people.Соломія, id, true);
    for (const day of ["22.12", "25.12", "29.12"]) await doneOn(id, people, day);
    expect(await history(id)).toBe("15.12 Тарас, 18.12 Оля, 22.12 Тарас, 25.12 Оля, 29.12 Соломія, 01.01 Тарас");
  });
});
