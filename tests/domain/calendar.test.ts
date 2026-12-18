import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { calendarDays, createEvent, deleteEvent, eventView, updateEvent, type EventInput } from "@/domain/calendar";
import type { Member } from "@/domain/members";
import { digestText } from "@/domain/notifications";
import { appleFeedText, setAppleFeed } from "@/domain/phone-calendars";
import { eventFromSentence } from "@/domain/sentence";
import { spaceStats } from "@/domain/stats";
import { resetDb, testDb } from "../helpers/db";
import { household, member, person } from "../helpers/people";

afterAll(() => testDb.$disconnect());

const KYIV = "Europe/Kyiv";

describe("T14. Речення", () => {
  // Зараз 15.12.2026, вівторок, 10:00 за Києвом (розділ 4.7 плану).
  const now = new Date("2026-12-15T10:00:00+02:00");

  it.each([
    // Таблиця з плану.
    ["Манікюр завтра о 14 на півтори години", "Манікюр", "2026-12-16", "14:00", 90, "NONE"],
    ["Танці щосереди о 17:30 на годину", "Танці", "2026-12-16", "17:30", 60, "WEEKLY"],
    ["Кіно в пт о 19", "Кіно", "2026-12-18", "19:00", 60, "NONE"],
    ["Збори у вівторок о 9", "Збори", "2026-12-22", "09:00", 60, "NONE"],
    ["Вечеря сьогодні о 19 на дві години", "Вечеря", "2026-12-15", "19:00", 120, "NONE"],
    ["Стоматолог 3 січня о 9:30", "Стоматолог", "2027-01-03", "09:30", 60, "NONE"],
    ["До бабусі в суботу", "До бабусі", "2026-12-19", null, null, "NONE"],
    // Як пишуть рідні.
    ["Батьківські збори 22.12 о 18", "Батьківські збори", "2026-12-22", "18:00", 60, "NONE"],
    ["Англійська по четвергах о 18 на 45 хвилин", "Англійська", "2026-12-17", "18:00", 45, "WEEKLY"],
    ["День народження мами 3 березня щороку", "День народження мами", "2027-03-03", null, null, "YEARLY"],
    ["Перукар післязавтра об 11", "Перукар", "2026-12-17", "11:00", 60, "NONE"],
    ["Кіно з Тарасом у п'ятницю з 19 до 21:30", "Кіно з Тарасом", "2026-12-18", "19:00", 150, "NONE"],
    ["Зустріч з подругами в сб о 7 вечора", "Зустріч з подругами", "2026-12-19", "19:00", 60, "NONE"],
    ["Комуналка щомісяця 20 числа", "Комуналка", "2026-12-20", null, null, "MONTHLY"],
    ["Танці щовівторка о 17", "Танці", "2026-12-15", "17:00", 60, "WEEKLY"],
  ] as const)("%s", (sentence, title, date, start, minutes, repeat) => {
    expect(eventFromSentence(sentence, now, KYIV)).toEqual({ title, date, start, minutes, repeat });
  });
});

async function family() {
  const [taras, olya, solomiia] = [await person("Тарас"), await person("Оля"), await person("Соломія")];
  const space = await household(taras, [
    { ...olya, plaid: "BLUE" },
    { ...solomiia, plaid: "GREEN", role: "CHILD" },
  ]);
  return {
    Тарас: await member(taras.userId, space.id),
    Оля: await member(olya.userId, space.id),
    Соломія: await member(solomiia.userId, space.id),
  };
}

const input = (over: Partial<EventInput> & Pick<EventInput, "title" | "date" | "members">): EventInput => ({
  start: null,
  minutes: null,
  repeat: "NONE",
  remind: "NONE",
  surprise: false,
  ...over,
});

describe("T15. Переведення годинників", () => {
  beforeEach(resetDb);

  it("танці щовівторка о 17:00 лишаються о 17:00; скасований не зачіпає решти, перенесений один раз", async () => {
    const people = await family();
    const solomiia = people.Соломія;
    const now = new Date("2025-03-20T12:00:00+02:00");
    const id = randomUUID();
    await createEvent(testDb, now, solomiia, {
      id,
      ...input({ title: "Танці", date: "2025-03-25", start: "17:00", minutes: 60, repeat: "WEEKLY", members: [solomiia.id] }),
    });

    const dances = async (from: string, days: number) =>
      (await calendarDays(testDb, now, solomiia, from, days)).days.flatMap((d) => d.events.map((e) => ({ day: d.date, start: e.start, at: e.at })));

    // 30.03.2025 Київ перейшов на літній час: 17:00 стало 14:00 UTC замість 15:00.
    expect(await dances("2025-03-24", 14)).toEqual([
      { day: "2025-03-25", start: "17:00", at: "2025-03-25T15:00:00.000Z" },
      { day: "2025-04-01", start: "17:00", at: "2025-04-01T14:00:00.000Z" },
    ]);

    await deleteEvent(testDb, now, solomiia, id, "2025-04-08T14:00:00.000Z", "one");
    await updateEvent(
      testDb,
      now,
      solomiia,
      id,
      "2025-04-15T14:00:00.000Z",
      "one",
      input({ title: "Танці", date: "2025-04-16", start: "18:00", minutes: 60, repeat: "WEEKLY", members: [solomiia.id] }),
    );

    expect(await dances("2025-03-31", 28)).toEqual([
      { day: "2025-04-01", start: "17:00", at: "2025-04-01T14:00:00.000Z" },
      { day: "2025-04-16", start: "18:00", at: "2025-04-15T14:00:00.000Z" },
      { day: "2025-04-22", start: "17:00", at: "2025-04-22T14:00:00.000Z" },
    ]);
  });
});

describe("T16. Сюрприз", () => {
  beforeEach(resetDb);

  it("Оля не бачить ні назви, ні місця, ні автора вечері на даху", async () => {
    const people = await family();
    const { Тарас: taras, Оля: olya } = people;
    const now = new Date("2026-12-15T10:00:00+02:00");
    const id = randomUUID();
    await createEvent(testDb, now, taras, {
      id,
      ...input({ title: "Вечеря на даху", date: "2026-12-16", start: "19:00", minutes: 120, surprise: true, members: [taras.id, people.Соломія.id] }),
    });
    // Місця у формі поки немає, але поле в базі є: сервер мусить відрізати і його.
    await testDb.event.update({ where: { id }, data: { place: "Дах на Подолі" } });

    const seen = async (viewer: Member) => [
      await calendarDays(testDb, now, viewer, "2026-12-16", 1),
      await calendarDays(testDb, now, viewer, "2026-12-14", 7),
      await eventView(testDb, now, viewer, id, null),
      await eventView(testDb, now, viewer, id, "2026-12-16T17:00:00.000Z"),
      await digestText(testDb, viewer.id, "2026-12-15"),
      // Підписка Apple (етап 12): той самий календар у телефоні.
      await appleFeedText(testDb, now, (await setAppleFeed(testDb, now, viewer, { on: true })).token!),
    ];

    const forOlya = JSON.stringify(await seen(olya));
    for (const secret of ["Вечеря", "даху", "Подолі", "Тарас", taras.id, taras.userId]) expect(forOlya).not.toContain(secret);
    // Час і «зайнято» Оля бачить: тест не пройде на порожніх відповідях.
    expect(forOlya).toContain("19:00–21:00 зайнято");
    expect(forOlya).toContain('"busy":true');
    expect(forOlya).toContain("SUMMARY:Зайнято");

    expect(JSON.stringify(await seen(taras))).toContain("Вечеря на даху");

    // Статистика: імена в ній бачать усі, тож видати сюрприз може лише +1 Тарасові в «спільних планах».
    const plans = async (at: Date) => {
      const stats = await spaceStats(testDb, at, olya, "week");
      for (const secret of ["Вечеря", "даху", "Подолі"]) expect(JSON.stringify(stats)).not.toContain(secret);
      return stats.people.find((p) => p.id === taras.id)?.counts.plans;
    };
    expect(await plans(now)).toBe(0);
    // Вечеря минула: тепер можна.
    expect(await plans(new Date("2026-12-16T22:00:00+02:00"))).toBe(1);
  });
});
