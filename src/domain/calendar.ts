import type { Event, EventException, EventMember, Plaid, Prisma } from "@/generated/prisma/client";
import type { Db } from "@/server/db";
import { conflict, forbidden, invalid, isUniqueViolation, notFound } from "./errors";
import { isUuid, listMembers } from "./members";
import { notify } from "./notifications";
import type { IcsItem } from "./calendars/ics-write";
import type { EventRepeat } from "./sentence";
import {
  DAY_MS,
  addDays,
  addMinutes,
  dayName,
  eventDays,
  isDate,
  localDate,
  localTime,
  shiftDate,
  weekdayOf,
  zonedInstant,
  type EventRule,
} from "./time";

// Календар за етапом 5 плану. У базі перший раз події і правило повтору; окремі повтори
// (скасовані й перенесені) живуть у EventException за своїм первісним початком.

type Tx = Prisma.TransactionClient;

export const EVENT_TITLE_MAX = 120;
const MEMBERS_MAX = 12;
const DAYS_MAX = 42;
const LENGTH_MAX = 24 * 60;
// Нагадування про подію на увесь день: зранку, а не опівночі.
const ALL_DAY_REMIND = "09:00";
// Worker міг лежати саме тоді. Годину після цього ще нагадуємо, як і зі зведенням.
const REMIND_WINDOW_MIN = 60;

export type EventRemind = "DAY" | "HOUR" | "NONE";
export type EditScope = "one" | "following";

const REMIND_MINUTES: Record<EventRemind, number | null> = { DAY: 1440, HOUR: 60, NONE: null };

export interface EventInput {
  title: string;
  date: string;
  /** «14:00»; null — увесь день. */
  start: string | null;
  minutes: number | null;
  repeat: EventRepeat;
  remind: EventRemind;
  /** Сюрприз: хто не йде і не автор, бачить лише час і «зайнято». */
  surprise: boolean;
  members: string[];
}

/** Хто дивиться: його халабуда і пояс. */
export interface Viewer {
  id: string;
  spaceId: string;
  space: { timezone: string };
  digestAt?: string | null;
}

export interface PersonView {
  id: string;
  name: string;
  plaid: Plaid | null;
}

interface OccurrenceBase {
  id: string;
  /** Первісний початок повтору: за ним змінюють чи прибирають саме цей раз. */
  at: string;
  date: string;
  start: string | null;
  end: string | null;
  allDay: boolean;
}

/** Сюрприз для того, хто не бере участі: лише час. */
export interface BusyView extends OccurrenceBase {
  busy: true;
}

export interface OpenView extends OccurrenceBase {
  busy: false;
  title: string;
  place: string | null;
  who: string;
  people: PersonView[];
  repeats: boolean;
  surprise: boolean;
  /** Змінити й прибрати можуть автор і ті, хто йде. */
  mine: boolean;
  /** Блок з календаря телефона: його не відкривають і не змінюють тут. */
  external?: boolean;
}

export type OccurrenceView = BusyView | OpenView;

const EVENT_INCLUDE = {
  exceptions: true,
  members: {
    where: { attends: true },
    include: { membership: { select: { id: true, plaid: true, leftAt: true, user: { select: { displayName: true } } } } },
  },
} satisfies Prisma.EventInclude;

type EventRow = Event & {
  exceptions: EventException[];
  members: (EventMember & { membership: { id: string; plaid: Plaid | null; leftAt: Date | null; user: { displayName: string } } })[];
};

interface Occurrence {
  event: EventRow;
  at: Date;
  startsAt: Date;
  endsAt: Date;
}

// ---------- Повтор ----------

const BYDAY = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];

function rruleOf(repeat: EventRepeat, date: string): string | null {
  if (repeat === "WEEKLY") return `FREQ=WEEKLY;BYDAY=${BYDAY[weekdayOf(date) - 1]}`;
  if (repeat === "MONTHLY") return "FREQ=MONTHLY";
  if (repeat === "YEARLY") return "FREQ=YEARLY";
  return null;
}

function ruleOf(rrule: string | null): EventRule | null {
  if (!rrule) return null;
  const parts = Object.fromEntries(rrule.split(";").map((p) => p.split("=")));
  if (parts.FREQ !== "WEEKLY" && parts.FREQ !== "MONTHLY" && parts.FREQ !== "YEARLY") return null;
  const weekdays = String(parts.BYDAY ?? "")
    .split(",")
    .map((code) => BYDAY.indexOf(code) + 1)
    .filter((d) => d > 0);
  return { freq: parts.FREQ, weekdays };
}

const repeatOf = (rrule: string | null): EventRepeat => ruleOf(rrule)?.freq ?? "NONE";

/** Як подія повторюється: перший день, година в поясі події, тривалість. */
function scheduleOf(event: Event) {
  const zone = event.timezone;
  const length = event.endsAt.getTime() - event.startsAt.getTime();
  return {
    zone,
    rule: ruleOf(event.rrule),
    first: localDate(event.startsAt, zone),
    time: event.allDay ? "00:00" : localTime(event.startsAt, zone),
    length,
    days: Math.max(1, Math.round(length / DAY_MS)),
  };
}

/** Кінець повтору, що почався в день day: увесь день закінчується опівночі, хоч би яким був день після переведення годинників. */
function endOf(event: Event, schedule: ReturnType<typeof scheduleOf>, day: string, startsAt: Date): Date {
  return event.allDay ? zonedInstant(shiftDate(day, schedule.days), "00:00", schedule.zone) : new Date(startsAt.getTime() + schedule.length);
}

/**
 * Повтори, що починаються в [from, to). Час рахуємо від дня в поясі події, тож танці о 17:00
 * лишаються о 17:00 після переведення годинників. Скасовані пропускаємо, перенесені показуємо один раз — на новому місці.
 */
function occurrences(event: EventRow, from: Date, to: Date): Occurrence[] {
  if (!event.rrule) {
    return event.startsAt >= from && event.startsAt < to ? [{ event, at: event.startsAt, startsAt: event.startsAt, endsAt: event.endsAt }] : [];
  }
  const schedule = scheduleOf(event);
  const changed = new Set(event.exceptions.map((e) => e.originalStart.getTime()));
  const list: Occurrence[] = [];
  for (const day of eventDays(schedule.rule, schedule.first, shiftDate(localDate(from, schedule.zone), -1), localDate(to, schedule.zone))) {
    const at = zonedInstant(day, schedule.time, schedule.zone);
    if (event.repeatUntil && at >= event.repeatUntil) break;
    if (changed.has(at.getTime()) || at < from || at >= to) continue;
    list.push({ event, at, startsAt: at, endsAt: endOf(event, schedule, day, at) });
  }
  for (const e of event.exceptions) {
    if (e.cancelled || !e.newStartsAt || !e.newEndsAt) continue;
    if (event.repeatUntil && e.originalStart >= event.repeatUntil) continue;
    if (e.newStartsAt >= from && e.newStartsAt < to) list.push({ event, at: e.originalStart, startsAt: e.newStartsAt, endsAt: e.newEndsAt });
  }
  return list;
}

/** Саме цей повтор за первісним початком at; скасований чи вигаданий — null. */
function findOccurrence(event: EventRow, at: Date): Occurrence | null {
  if (!event.rrule) return at.getTime() === event.startsAt.getTime() ? { event, at, startsAt: event.startsAt, endsAt: event.endsAt } : null;
  if (event.repeatUntil && at >= event.repeatUntil) return null;
  const schedule = scheduleOf(event);
  const day = localDate(at, schedule.zone);
  if (eventDays(schedule.rule, schedule.first, day, day).length === 0) return null;
  if (zonedInstant(day, schedule.time, schedule.zone).getTime() !== at.getTime()) return null;
  const exception = event.exceptions.find((e) => e.originalStart.getTime() === at.getTime());
  if (exception?.cancelled) return null;
  if (exception?.newStartsAt && exception.newEndsAt) return { event, at, startsAt: exception.newStartsAt, endsAt: exception.newEndsAt };
  return { event, at, startsAt: at, endsAt: endOf(event, schedule, day, at) };
}

function eventsBetween(db: Db | Tx, spaceId: string, from: Date, to: Date, where: Prisma.EventWhereInput = {}) {
  return db.event.findMany({
    where: {
      ...where,
      spaceId,
      OR: [
        { rrule: null, startsAt: { gte: from, lt: to } },
        { rrule: { not: null }, startsAt: { lt: to }, OR: [{ repeatUntil: null }, { repeatUntil: { gt: from } }] },
        { exceptions: { some: { newStartsAt: { gte: from, lt: to } } } },
      ],
    },
    include: EVENT_INCLUDE,
  });
}

// ---------- Що бачить людина ----------

const isInsider = (event: EventRow, viewerId: string) => event.createdById === viewerId || event.members.some((m) => m.membershipId === viewerId);

/** «усі разом», «Оля», «Оля і Тарас». */
function whoText(names: string[], everyone: boolean): string {
  if (everyone) return "усі разом";
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} і ${names[names.length - 1]}` : (names[0] ?? "");
}

/**
 * Один повтор очима viewer. Сюрприз для того, хто не йде і не автор, збираємо з нуля лише з часу:
 * назва, місце, автор і люди туди навіть не потрапляють (розділ 4.6 плану).
 */
function view(o: Occurrence, viewer: Viewer, order: string[]): OccurrenceView {
  const zone = viewer.space.timezone;
  const { event } = o;
  const base: OccurrenceBase = {
    id: event.id,
    at: o.at.toISOString(),
    date: localDate(o.startsAt, zone),
    start: event.allDay ? null : localTime(o.startsAt, zone),
    end: event.allDay ? null : localTime(o.endsAt, zone),
    allDay: event.allDay,
  };
  const insider = isInsider(event, viewer.id);
  if (event.visibility === "BUSY" && !insider) return { ...base, busy: true };

  const people = event.members
    .filter((m) => !m.membership.leftAt)
    .sort((a, b) => order.indexOf(a.membershipId) - order.indexOf(b.membershipId))
    .map((m) => ({ id: m.membershipId, name: m.membership.user.displayName, plaid: m.membership.plaid }));
  const everyone = order.length > 1 && order.every((id) => people.some((p) => p.id === id));
  return {
    ...base,
    busy: false,
    title: event.title,
    place: event.place,
    who: whoText(
      people.map((p) => p.name),
      everyone,
    ),
    people,
    repeats: !!event.rrule,
    surprise: event.visibility === "BUSY",
    mine: insider,
  };
}

const byTime = (a: OccurrenceView, b: OccurrenceView) =>
  Number(b.allDay) - Number(a.allDay) || (a.start ?? "").localeCompare(b.start ?? "") || a.id.localeCompare(b.id);

async function viewsBetween(db: Db | Tx, viewer: Viewer, fromDay: string, toDay: string): Promise<OccurrenceView[]> {
  const zone = viewer.space.timezone;
  const from = zonedInstant(fromDay, "00:00", zone);
  const to = zonedInstant(shiftDate(toDay, 1), "00:00", zone);
  const [events, members] = await Promise.all([eventsBetween(db, viewer.spaceId, from, to), listMembers(db, viewer.spaceId)]);
  const order = members.map((m) => m.id);
  return events.flatMap((e) => occurrences(e, from, to).map((o) => view(o, viewer, order))).sort(byTime);
}

/** «Оля, робочий календар». */
function phoneWho(name: string, label: string): string {
  const what = label.trim().toLocaleLowerCase("uk");
  return `${name}, ${what.includes("календар") ? what : `${what} календар`}`;
}

/**
 * Зайнятість з календарів телефона тих, хто живе в халабуді. У режимі «зайнято» назви в базі немає взагалі,
 * тож і показувати нічого, крім «Зайнято». Відкликаний календар не показуємо: його дані застаріли.
 */
async function externalViews(db: Db | Tx, viewer: Viewer, fromDay: string, toDay: string): Promise<OpenView[]> {
  const zone = viewer.space.timezone;
  const from = zonedInstant(fromDay, "00:00", zone);
  const to = zonedInstant(shiftDate(toDay, 1), "00:00", zone);
  const rows = await db.externalEvent.findMany({
    where: {
      startsAt: { gte: from, lt: to },
      link: { brokenAt: null, membership: { spaceId: viewer.spaceId, leftAt: null } },
    },
    include: { link: { select: { id: true, label: true, membership: { select: { id: true, plaid: true, user: { select: { displayName: true } } } } } } },
  });
  return rows.map((row) => {
    const person = row.link.membership;
    return {
      id: `${row.link.id}:${row.uid}`,
      at: row.startsAt.toISOString(),
      date: localDate(row.startsAt, zone),
      start: row.allDay ? null : localTime(row.startsAt, zone),
      end: row.allDay ? null : localTime(row.endsAt, zone),
      allDay: row.allDay,
      busy: false,
      title: row.title ?? "Зайнято",
      place: null,
      who: phoneWho(person.user.displayName, row.link.label),
      people: [{ id: person.id, name: person.user.displayName, plaid: person.plaid }],
      repeats: false,
      surprise: false,
      mine: false,
      external: true,
    };
  });
}

/**
 * Події для календаря телефона: те саме, що людина бачить на екрані, кожен повтор окремо.
 * Чужий сюрприз — лише «Зайнято» без місця (4.6). «Лише мої» — ті, куди людина йде.
 */
export async function phoneItems(db: Db, viewer: Viewer, fromDay: string, toDay: string, onlyMine: boolean): Promise<IcsItem[]> {
  const zone = viewer.space.timezone;
  const from = zonedInstant(fromDay, "00:00", zone);
  const to = zonedInstant(shiftDate(toDay, 1), "00:00", zone);
  const [events, members] = await Promise.all([eventsBetween(db, viewer.spaceId, from, to), listMembers(db, viewer.spaceId)]);
  const order = members.map((m) => m.id);
  return events.flatMap((event) => {
    if (onlyMine && !event.members.some((m) => m.membershipId === viewer.id)) return [];
    return occurrences(event, from, to).map((o) => {
      const shown = view(o, viewer, order);
      return {
        uid: `${event.id}-${o.at.getTime()}@khalabuda`,
        startsAt: o.startsAt,
        endsAt: o.endsAt,
        allDay: event.allDay ? { start: localDate(o.startsAt, zone), end: localDate(o.endsAt, zone) } : null,
        title: shown.busy ? "Зайнято" : shown.title,
        place: shown.busy ? null : shown.place,
      };
    });
  });
}

/** Дні календаря: «тиждень» — сім днів від понеділка, «день» — один. */
export async function calendarDays(db: Db, now: Date, viewer: Viewer, from: string | null, days: number) {
  const today = localDate(now, viewer.space.timezone);
  const first = from ?? today;
  if (!isDate(first) || !Number.isInteger(days) || days < 1 || days > DAYS_MAX) throw invalid();
  const last = shiftDate(first, days - 1);
  const [own, phones] = await Promise.all([viewsBetween(db, viewer, first, last), externalViews(db, viewer, first, last)]);
  const all = [...own, ...phones].sort(byTime);
  return {
    today,
    // Для підказки «О 20:30 бот нагадає…»: у кожного своя година зведення.
    digestAt: viewer.digestAt ?? null,
    days: Array.from({ length: days }, (_, i) => {
      const date = shiftDate(first, i);
      return { date, events: all.filter((v) => v.date === date) };
    }),
  };
}

/** Плани всіх на день для вечірнього зведення. Сюрприз — лише «зайнято». */
export async function planLines(db: Db, viewer: Viewer, date: string): Promise<string[]> {
  const views = await viewsBetween(db, viewer, date, date);
  return views.map((v) => {
    const when = v.allDay ? "увесь день:" : `${v.start}–${v.end}`;
    return v.busy ? `• ${when} зайнято` : `• ${when} ${v.title}${v.who ? ` · ${v.who}` : ""}`;
  });
}

// ---------- Одна подія ----------

async function loadEvent(db: Db | Tx, viewer: Viewer, eventId: string): Promise<EventRow> {
  if (!isUuid(eventId)) throw notFound();
  const event = await db.event.findFirst({ where: { id: eventId, spaceId: viewer.spaceId }, include: EVENT_INCLUDE });
  if (!event) throw notFound();
  return event;
}

/** Чужа чи неіснуюча подія: 404 раніше, ніж обробник прочитає тіло. */
export async function findEvent(db: Db, viewer: Viewer, eventId: string): Promise<void> {
  await loadEvent(db, viewer, eventId);
}

function parseAt(at: string | null): Date | null {
  if (at === null) return null;
  const parsed = new Date(at);
  if (Number.isNaN(parsed.getTime())) throw notFound();
  return parsed;
}

export interface EventEdit {
  date: string;
  start: string | null;
  minutes: number | null;
  repeat: EventRepeat;
  remind: EventRemind;
  surprise: boolean;
  members: string[];
  /** Перший раз: «цю й наступні» тоді означає всю подію. */
  first: boolean;
}

/** Подія за id (і повтор за at) для форми «Змінити». Сюрприз для стороннього — той самий «зайнято». */
export async function eventView(db: Db, now: Date, viewer: Viewer, eventId: string, atRaw: string | null): Promise<OccurrenceView & { edit?: EventEdit }> {
  const event = await loadEvent(db, viewer, eventId);
  const occurrence = findOccurrence(event, parseAt(atRaw) ?? event.startsAt);
  if (!occurrence) throw notFound();
  const members = await listMembers(db, viewer.spaceId);
  const shown = view(occurrence, viewer, members.map((m) => m.id));
  if (shown.busy || !shown.mine) return shown;
  const zone = viewer.space.timezone;
  return {
    ...shown,
    edit: {
      date: localDate(occurrence.startsAt, zone),
      start: event.allDay ? null : localTime(occurrence.startsAt, zone),
      minutes: event.allDay ? null : Math.round((occurrence.endsAt.getTime() - occurrence.startsAt.getTime()) / 60_000),
      repeat: repeatOf(event.rrule),
      remind: event.remindBefore === 1440 ? "DAY" : event.remindBefore === 60 ? "HOUR" : "NONE",
      surprise: event.visibility === "BUSY",
      members: event.members.filter((m) => !m.membership.leftAt).map((m) => m.membershipId),
      first: occurrence.at.getTime() === event.startsAt.getTime(),
    },
  };
}

// ---------- Створення й зміна ----------

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function clean(input: EventInput) {
  const title = input.title.trim();
  if (!title || title.length > EVENT_TITLE_MAX || !isDate(input.date)) throw invalid();
  if (input.start !== null && !TIME.test(input.start)) throw invalid();
  const minutes = input.start === null ? null : input.minutes;
  if (minutes !== null && (!Number.isInteger(minutes) || minutes < 5 || minutes > LENGTH_MAX)) throw invalid();
  const members = [...new Set(input.members)];
  if (members.length === 0 || members.length > MEMBERS_MAX || members.length !== input.members.length || members.some((id) => !isUuid(id))) throw invalid();
  return { ...input, title, minutes: minutes ?? (input.start === null ? null : 60), members };
}

type Clean = ReturnType<typeof clean>;

async function checkMembers(db: Db | Tx, viewer: Viewer, members: string[]) {
  const found = await db.membership.count({ where: { id: { in: members }, spaceId: viewer.spaceId, leftAt: null } });
  if (found !== members.length) throw invalid();
}

function timingOf(data: Clean, zone: string) {
  if (data.start === null) {
    return { allDay: true, startsAt: zonedInstant(data.date, "00:00", zone), endsAt: zonedInstant(shiftDate(data.date, 1), "00:00", zone) };
  }
  const startsAt = zonedInstant(data.date, data.start, zone);
  return { allDay: false, startsAt, endsAt: addMinutes(startsAt, data.minutes!) };
}

function fieldsOf(data: Clean, zone: string) {
  return {
    title: data.title,
    ...timingOf(data, zone),
    rrule: rruleOf(data.repeat, data.date),
    visibility: data.surprise ? ("BUSY" as const) : ("FULL" as const),
    remindBefore: REMIND_MINUTES[data.remind],
  };
}

async function setMembers(tx: Tx, eventId: string, spaceId: string, data: Clean) {
  await tx.eventMember.deleteMany({ where: { eventId } });
  await tx.eventMember.createMany({
    data: data.members.map((membershipId) => ({ eventId, spaceId, membershipId, attends: true, remind: data.remind !== "NONE" })),
  });
}

async function insertEvent(tx: Tx, now: Date, spaceId: string, authorId: string, zone: string, data: Clean, extra: { id?: string; repeatUntil?: Date | null } = {}) {
  const event = await tx.event.create({
    data: { ...fieldsOf(data, zone), ...extra, spaceId, createdById: authorId, timezone: zone, createdAt: now },
  });
  await setMembers(tx, event.id, spaceId, data);
  return event;
}

export async function createEvent(db: Db, now: Date, actor: Viewer, input: EventInput & { id: string }) {
  if (!isUuid(input.id)) throw invalid();
  const data = clean(input);
  // Повтор того самого запиту повертає вже створене; чужий id — ні.
  const again = async () => {
    const existing = await db.event.findUnique({ where: { id: input.id }, select: { spaceId: true, createdById: true } });
    if (existing?.spaceId === actor.spaceId && existing.createdById === actor.id) return { id: input.id };
    throw conflict();
  };
  if (await db.event.findUnique({ where: { id: input.id }, select: { id: true } })) return again();
  await checkMembers(db, actor, data.members);
  try {
    await db.$transaction((tx) => insertEvent(tx, now, actor.spaceId, actor.id, actor.space.timezone, data, { id: input.id }));
  } catch (error) {
    if (isUniqueViolation(error)) return again();
    throw error;
  }
  return { id: input.id };
}

/** Блокує подію: дві зміни «цю й наступні» одночасно не розріжуть повтор двічі. */
async function lockEvent(tx: Tx, viewer: Viewer, eventId: string): Promise<EventRow> {
  if (!isUuid(eventId)) throw notFound();
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Event" WHERE "id" = ${eventId}::uuid AND "spaceId" = ${viewer.spaceId}::uuid FOR UPDATE`;
  if (rows.length === 0) throw notFound();
  const event = await loadEvent(tx, viewer, eventId);
  if (isInsider(event, viewer.id)) return event;
  // Про сюрприз сторонній знає лише «зайнято»; що там можна щось змінити, йому теж знати не треба.
  throw event.visibility === "BUSY" ? notFound() : forbidden();
}

const sameMoment = (a: Date | null, b: Date | null) => (a?.getTime() ?? null) === (b?.getTime() ?? null);

/**
 * «Лише цю» чи «цю й наступні». Подія без повтору і перший раз із «наступними» змінюють усю подію.
 * «Лише цю»: якщо змінився тільки час — переносимо повтор; інакше цей раз скасовуємо, а на його місці окрема подія.
 * «Цю й наступні»: старий повтор закінчується перед цим разом, далі йде нова подія.
 */
export async function updateEvent(db: Db, now: Date, actor: Viewer, eventId: string, atRaw: string | null, scope: EditScope, input: EventInput) {
  const data = clean(input);
  await checkMembers(db, actor, data.members);
  await db.$transaction(async (tx) => {
    const event = await lockEvent(tx, actor, eventId);
    const occurrence = findOccurrence(event, parseAt(atRaw) ?? event.startsAt);
    if (!occurrence) throw notFound();
    const zone = event.timezone;
    const fields = fieldsOf(data, zone);
    const first = occurrence.at.getTime() === event.startsAt.getTime();

    if (!event.rrule || (scope === "following" && first)) {
      await tx.event.update({ where: { id: event.id }, data: fields });
      const sameSchedule = sameMoment(fields.startsAt, event.startsAt) && sameMoment(fields.endsAt, event.endsAt) && fields.rrule === event.rrule;
      // Винятки прив'язані до первісних початків: новий розклад робить їх чужими.
      if (!sameSchedule) await tx.eventException.deleteMany({ where: { eventId: event.id } });
      await setMembers(tx, event.id, event.spaceId, data);
      return;
    }

    if (scope === "following") {
      await tx.event.update({ where: { id: event.id }, data: { repeatUntil: occurrence.at } });
      await tx.eventException.deleteMany({ where: { eventId: event.id, originalStart: { gte: occurrence.at } } });
      await insertEvent(tx, now, event.spaceId, event.createdById, zone, data, { repeatUntil: event.repeatUntil });
      return;
    }

    const members = event.members.map((m) => m.membershipId).sort();
    const onlyMoved =
      data.title === event.title &&
      fields.rrule !== null &&
      repeatOf(fields.rrule) === repeatOf(event.rrule) &&
      fields.visibility === event.visibility &&
      fields.remindBefore === event.remindBefore &&
      fields.allDay === event.allDay &&
      JSON.stringify([...data.members].sort()) === JSON.stringify(members);
    const key = { eventId_originalStart: { eventId: event.id, originalStart: occurrence.at } };
    if (onlyMoved) {
      const moved = { cancelled: false, newStartsAt: fields.startsAt, newEndsAt: fields.endsAt };
      await tx.eventException.upsert({ where: key, create: { eventId: event.id, originalStart: occurrence.at, ...moved }, update: moved });
      return;
    }
    const cancelled = { cancelled: true, newStartsAt: null, newEndsAt: null };
    await tx.eventException.upsert({ where: key, create: { eventId: event.id, originalStart: occurrence.at, ...cancelled }, update: cancelled });
    await insertEvent(tx, now, event.spaceId, event.createdById, zone, { ...data, repeat: "NONE" });
  });
  return { ok: true };
}

/** «Лише цю» скасовує один раз; «цю й наступні» обрізає повтор; з першого разу — уся подія. */
export async function deleteEvent(db: Db, _now: Date, actor: Viewer, eventId: string, atRaw: string | null, scope: EditScope) {
  await db.$transaction(async (tx) => {
    const event = await lockEvent(tx, actor, eventId);
    const occurrence = findOccurrence(event, parseAt(atRaw) ?? event.startsAt);
    if (!occurrence) throw notFound();
    const first = occurrence.at.getTime() === event.startsAt.getTime();
    if (!event.rrule || (scope === "following" && first)) {
      await tx.event.delete({ where: { id: event.id } });
      return;
    }
    if (scope === "following") {
      await tx.event.update({ where: { id: event.id }, data: { repeatUntil: occurrence.at } });
      await tx.eventException.deleteMany({ where: { eventId: event.id, originalStart: { gte: occurrence.at } } });
      return;
    }
    const cancelled = { cancelled: true, newStartsAt: null, newEndsAt: null };
    await tx.eventException.upsert({
      where: { eventId_originalStart: { eventId: event.id, originalStart: occurrence.at } },
      create: { eventId: event.id, originalStart: occurrence.at, ...cancelled },
      update: cancelled,
    });
  });
  return { ok: true };
}

// ---------- Нагадування ----------

function remindAt(o: Occurrence): Date {
  const { event } = o;
  if (!event.allDay) return addMinutes(o.startsAt, -event.remindBefore!);
  const day = localDate(o.startsAt, event.timezone);
  return zonedInstant(shiftDate(day, -Math.floor(event.remindBefore! / 1440)), ALL_DAY_REMIND, event.timezone);
}

/**
 * Ставить у чергу нагадування тим, хто йде. Лише після того, як настав час, і до початку події;
 * подію, створену вже після часу нагадування, не нагадуємо: людина щойно сама її додала.
 */
export async function enqueueEventReminders(db: Db, now: Date): Promise<void> {
  const from = addDays(now, -1);
  const to = addMinutes(now, 2 * 1440);
  const spaces = await db.space.findMany({ where: { deletedAt: null, events: { some: { remindBefore: { not: null } } } }, select: { id: true } });
  for (const space of spaces) {
    const events = await eventsBetween(db, space.id, from, to, { remindBefore: { not: null } });
    for (const event of events) {
      for (const o of occurrences(event, from, to)) {
        const at = remindAt(o);
        const notYet = event.allDay ? o.endsAt > now : o.startsAt > now;
        if (at > now || at.getTime() <= now.getTime() - REMIND_WINDOW_MIN * 60_000 || !notYet || at < event.createdAt) continue;
        for (const m of event.members) {
          if (!m.remind || m.membership.leftAt) continue;
          const key = `event:${event.id}:${o.startsAt.toISOString()}:${event.remindBefore}:${m.membershipId}`;
          if (await db.notification.findUnique({ where: { dedupeKey: key }, select: { id: true } })) continue;
          const day = localDate(o.startsAt, event.timezone);
          await notify(
            db,
            now,
            m.membershipId,
            "event.remind",
            (deliveryDay) => {
              const when = dayName(day, deliveryDay);
              const head = when.charAt(0).toUpperCase() + when.slice(1);
              const text = event.allDay ? `${head}: ${event.title}` : `${head} о ${localTime(o.startsAt, event.timezone)}: ${event.title}`;
              return { text, open: `/calendar?space=${event.spaceId}&day=${day}`, button: "Відкрити" };
            },
            key,
          );
        }
      }
    }
  }
}
