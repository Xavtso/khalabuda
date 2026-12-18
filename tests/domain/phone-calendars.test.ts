import { randomUUID } from "node:crypto";
import ICAL from "ical.js";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { calendarDays, createEvent, deleteEvent, updateEvent, type EventInput } from "@/domain/calendar";
import { leaveSpace } from "@/domain/members";
import { addIcsLink, appleFeedText, phoneCalendars, setAppleFeed, syncPhoneCalendars, type IcsFetch } from "@/domain/phone-calendars";
import { sealer } from "@/server/ics-fetch";
import { resetDb, testDb } from "../helpers/db";
import { failure, household, member, person } from "../helpers/people";

beforeEach(resetDb);
afterAll(() => testDb.$disconnect());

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

/** Що побачить календар телефона: читаємо назад бібліотекою, а не своїм кодом. */
function readBack(text: string) {
  const root = new ICAL.Component(ICAL.parse(text));
  return root.getAllSubcomponents("vevent").map((v) => {
    const event = new ICAL.Event(v);
    return {
      title: event.summary,
      place: (v.getFirstPropertyValue("location") as string | null) ?? null,
      start: event.startDate.isDate ? event.startDate.toString() : event.startDate.toJSDate().toISOString(),
    };
  });
}

/** Усе, що лежить у базі, одним рядком: секрет не має знайтися ніде. */
async function wholeDb(): Promise<string> {
  const tables = await testDb.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  const dumps = await Promise.all(
    tables.map(({ tablename }) => testDb.$queryRawUnsafe<{ row: string }[]>(`SELECT row_to_json(t)::text AS row FROM "${tablename}" t`)),
  );
  return dumps.flat().map((r) => r.row).join("\n");
}

const DANCES = "Танці: сальса, бачата; студія «Рух» \\ другий поверх, вхід з двору біля кавʼярні";
const PLACE = "Студія «Рух», вхід з двору;\nдругий поверх";

describe("T29. Експорт", () => {
  it("підписка Apple: час, повтор і скасований день збігаються, відкликане посилання дає 404", async () => {
    const { Тарас, Оля, Соломія } = await family();
    // 29 березня 2026 Київ переходить на літній час: 17:00 з 15:00 UTC стає 14:00 UTC.
    const now = new Date("2026-03-20T12:00:00+02:00");
    const dances = randomUUID();
    await createEvent(testDb, now, Соломія, {
      id: dances,
      ...input({ title: DANCES, date: "2026-03-17", start: "17:00", minutes: 60, repeat: "WEEKLY", members: [Соломія.id] }),
    });
    // Місця у формі ще немає, але поле є: адресу часто вставляють у два рядки.
    await testDb.event.update({ where: { id: dances }, data: { place: PLACE } });
    await deleteEvent(testDb, now, Соломія, dances, "2026-03-31T14:00:00.000Z", "one");
    await updateEvent(
      testDb,
      now,
      Соломія,
      dances,
      "2026-04-07T14:00:00.000Z",
      "one",
      input({ title: DANCES, date: "2026-04-07", start: "18:00", minutes: 60, repeat: "WEEKLY", members: [Соломія.id] }),
    );
    await createEvent(testDb, now, Тарас, { id: randomUUID(), ...input({ title: "До бабусі", date: "2026-03-22", members: [Тарас.id, Оля.id, Соломія.id] }) });
    await createEvent(testDb, now, Тарас, { id: randomUUID(), ...input({ title: "Стоматолог", date: "2026-03-23", start: "10:00", minutes: 30, members: [Тарас.id] }) });

    const { token } = await setAppleFeed(testDb, now, Соломія, { on: true });
    const text = await appleFeedText(testDb, now, token!);
    // RFC 5545: рядок до 75 байтів, а кирилиця — по два байти на літеру.
    expect(text.split("\r\n").filter((line) => Buffer.byteLength(line) > 75)).toEqual([]);
    const all = readBack(text);

    const danceStarts = all.filter((e) => e.title === DANCES).map((e) => e.start).sort();
    expect(danceStarts.slice(0, 5)).toEqual([
      "2026-03-17T15:00:00.000Z",
      "2026-03-24T15:00:00.000Z",
      // 31 березня скасовано
      "2026-04-07T15:00:00.000Z", // перенесено на 18:00 літнього часу
      "2026-04-14T14:00:00.000Z",
      "2026-04-21T14:00:00.000Z",
    ]);
    expect(all.find((e) => e.title === DANCES)?.place).toBe(PLACE);
    expect(all).toContainEqual({ title: "До бабусі", place: null, start: "2026-03-22" });
    expect(all.map((e) => e.title)).toContain("Стоматолог");

    // «Лише мої»: стоматолог Тараса зникає, бабуся лишається.
    await setAppleFeed(testDb, now, Соломія, { onlyMine: true });
    const mine = readBack(await appleFeedText(testDb, now, token!)).map((e) => e.title);
    expect(mine).toContain("До бабусі");
    expect(mine).not.toContain("Стоматолог");

    // Вимкнули — посилання мертве. Увімкнули знову — нове, а старе так і лишається мертвим.
    await setAppleFeed(testDb, now, Соломія, { on: false });
    expect(await failure(appleFeedText(testDb, now, token!))).toBe("not_found");
    const again = await setAppleFeed(testDb, now, Соломія, { on: true });
    expect(await failure(appleFeedText(testDb, now, token!))).toBe("not_found");
    expect(await appleFeedText(testDb, now, again.token!)).toContain("BEGIN:VEVENT");

    // Хто вийшов, той більше не бачить календаря халабуди.
    await leaveSpace(testDb, now, Соломія);
    expect(await failure(appleFeedText(testDb, now, again.token!))).toBe("not_found");
  });
});

const MEETING = "Співбесіда в Монобанку";
const URL_ICS = "webcal://p01-caldav.icloud.com/published/2/MTIzNDU2Nzg5MDEyMzQ1Ng";

/** Календар Олі з телефона: зустріч у середу й щопонеділкова планірка (у файлі пояс без опису). */
function workIcs({ meeting = true } = {}) {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Apple Inc.//macOS 15//EN",
    ...(meeting
      ? ["BEGIN:VEVENT", "UID:spivbesida-mono@icloud.com", "DTSTART;TZID=Europe/Kyiv:20261216T090000", "DTEND;TZID=Europe/Kyiv:20261216T130000", `SUMMARY:${MEETING}`, "END:VEVENT"]
      : []),
    "BEGIN:VEVENT",
    "UID:planirka@icloud.com",
    "DTSTART:20261207T080000Z",
    "DTEND:20261207T090000Z",
    "RRULE:FREQ=WEEKLY;BYDAY=MO",
    "EXDATE:20261221T080000Z",
    "SUMMARY:Планірка",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:birthday@icloud.com",
    "DTSTART;VALUE=DATE:20261217",
    "TRANSP:TRANSPARENT",
    "SUMMARY:День народження колеги",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

/** Телефон Олі: що віддає адреса календаря зараз, і скільки разів у неї стукали. */
function phone() {
  const state = { answer: { text: workIcs() } as Awaited<ReturnType<IcsFetch>>, calls: 0 };
  const fetchIcs: IcsFetch = async () => {
    state.calls += 1;
    return state.answer;
  };
  return { state, fetchIcs };
}

describe("T30. Імпорт", () => {
  it("«Лише зайнято»: назви немає ніде в базі, видалене зникає, закрите посилання не смикаємо без кінця", async () => {
    const { Тарас, Оля } = await family();
    const now = new Date("2026-12-15T10:00:00+02:00");
    const { state, fetchIcs } = phone();

    await addIcsLink(testDb, now, Оля, { url: URL_ICS, label: "Робочий", shareMode: "BUSY" }, fetchIcs, sealer);

    // Ні назви, ні UID зі словом «співбесіда», ні самої адреси календаря.
    const db = await wholeDb();
    for (const secret of ["Співбесіда", "Монобанк", "spivbesida", "Планірка", "MTIzNDU2Nzg5MDEyMzQ1Ng"]) expect(db).not.toContain(secret);

    // Тарас бачить робочу зустріч Олі як «Зайнято»; планірка 21 грудня скасована, день народження — вільний час.
    const week = async (at: Date) => (await calendarDays(testDb, at, Тарас, "2026-12-14", 14)).days.flatMap((d) => d.events.map((e) => ({ day: d.date, ...e })));
    const seen = (await week(now)).filter((e) => !e.busy && e.external);
    expect(seen.map((e) => [e.day, !e.busy && e.title, e.start, e.end, !e.busy && e.who])).toEqual([
      ["2026-12-14", "Зайнято", "10:00", "11:00", "Оля, робочий календар"],
      ["2026-12-16", "Зайнято", "09:00", "13:00", "Оля, робочий календар"],
    ]);
    expect((await phoneCalendars(testDb, now, Оля, sealer)).links).toEqual([
      expect.objectContaining({ label: "Робочий", provider: "Apple", shareMode: "BUSY", broken: false }),
    ]);

    // Оля видалила зустріч у телефоні: за 15 хв її немає і в нас.
    state.answer = { text: workIcs({ meeting: false }) };
    const later = new Date(now.getTime() + 16 * 60_000);
    await syncPhoneCalendars(testDb, later, fetchIcs, sealer);
    expect((await week(later)).filter((e) => !e.busy && e.external).map((e) => e.day)).toEqual(["2026-12-14"]);

    // Збій мережі — не привід: наступного разу пробуємо знову.
    state.answer = { failed: "failed" };
    await syncPhoneCalendars(testDb, new Date(later.getTime() + 16 * 60_000), fetchIcs, sealer);
    expect((await phoneCalendars(testDb, now, Оля, sealer)).links[0].broken).toBe(false);

    // Посилання закрили: позначаємо, просимо підʼєднати знову і більше туди не стукаємо.
    state.answer = { failed: "gone" };
    await syncPhoneCalendars(testDb, new Date(later.getTime() + 32 * 60_000), fetchIcs, sealer);
    const calls = state.calls;
    await syncPhoneCalendars(testDb, new Date(later.getTime() + 48 * 60_000), fetchIcs, sealer);
    await syncPhoneCalendars(testDb, new Date(later.getTime() + 24 * 60 * 60_000), fetchIcs, sealer);
    expect(state.calls).toBe(calls);
    expect((await phoneCalendars(testDb, now, Оля, sealer)).links[0].broken).toBe(true);
    // Застарілу зайнятість відкликаного календаря не показуємо.
    expect((await week(later)).filter((e) => !e.busy && e.external)).toEqual([]);
  });

  it("«З назвами»: Тарас бачить назву зустрічі", async () => {
    const { Тарас, Оля } = await family();
    const now = new Date("2026-12-15T10:00:00+02:00");
    const { fetchIcs } = phone();
    await addIcsLink(testDb, now, Оля, { url: URL_ICS, label: "Особистий", shareMode: "TITLES" }, fetchIcs, sealer);
    const day = (await calendarDays(testDb, now, Тарас, "2026-12-16", 1)).days[0].events;
    expect(day.map((e) => !e.busy && [e.title, e.who])).toEqual([[MEETING, "Оля, особистий календар"]]);
  });
});
