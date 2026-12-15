import type { CalendarLink, ShareMode } from "@/generated/prisma/client";
import type { Db } from "@/server/db";
import { phoneItems } from "./calendar";
import { readIcs } from "./calendars/ics-read";
import { writeIcs } from "./calendars/ics-write";
import { invalid, notFound } from "./errors";
import { isUuid, type Member } from "./members";
import { hashToken, newToken } from "./tokens";
import { DAY_MS, MINUTE_MS, localDate, shiftDate } from "./time";

// Етап 12: календарі телефона. З телефона в халабуду — за посиланням ICS (Apple, Outlook, інші);
// з халабуди в телефон — підписка ICS за посиланням, яке можна відкликати. Google чекає на проєкт у Google Cloud.

/** Що вміє зовнішній світ: дати текст календаря або сказати, що адресу закрили. Тести підміняють. */
export type IcsFetch = (url: string) => Promise<{ text: string } | { failed: "gone" | "failed" }>;

/** Шифрування адреси: сервер дає seal/unseal, тести — ті самі. */
export interface Sealer {
  seal(plain: string): string;
  unseal(sealed: string): string;
}

export const LINK_LABEL_MAX = 40;
const LINKS_MAX = 10;
// Оновлення кожні 15 хв (план, етап 12).
const SYNC_EVERY_MS = 15 * MINUTE_MS;
// Скільки вперед тримаємо зайнятість: календар халабуди гортають тижнями, а не роками.
const AHEAD_DAYS = 92;
// Підписка в телефоні: трохи минулого, щоб учорашнє не зникало, і рік уперед.
const FEED_PAST_DAYS = 30;
const FEED_AHEAD_DAYS = 365;

/** webcal:// — те саме https://, так його дає Apple. */
export function normalizeIcsUrl(raw: string): string | null {
  const trimmed = raw.trim().replace(/^webcals?:\/\//i, "https://");
  try {
    const url = new URL(trimmed);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** «Apple», «Outlook», «Google» за адресою: людині легше впізнати свій календар. */
function providerOf(url: string): string {
  const host = new URL(url).hostname;
  if (/(^|\.)icloud\.com$/.test(host)) return "Apple";
  if (/(^|\.)(outlook\.(com|live\.com|office365\.com|office\.com)|live\.com)$/.test(host)) return "Outlook";
  if (/(^|\.)google\.com$/.test(host)) return "Google";
  return "за посиланням";
}

export interface PhoneCalendarsView {
  links: { id: string; label: string; provider: string; shareMode: ShareMode; broken: boolean }[];
  apple: boolean;
  onlyMine: boolean;
}

export async function phoneCalendars(db: Db, _now: Date, actor: Member, sealer: Sealer): Promise<PhoneCalendarsView> {
  const [links, feeds] = await Promise.all([
    db.calendarLink.findMany({ where: { membershipId: actor.id, source: "ICS" }, orderBy: { id: "asc" } }),
    db.calendarFeed.findMany({ where: { membershipId: actor.id } }),
  ]);
  const apple = feeds.find((f) => f.target === "ICS");
  return {
    links: links.map((l) => ({
      id: l.id,
      label: l.label,
      provider: providerOf(sealer.unseal(l.secret)),
      shareMode: l.shareMode,
      broken: !!l.brokenAt,
    })),
    apple: !!apple,
    onlyMine: apple?.onlyMine ?? false,
  };
}

function span(now: Date, zone: string) {
  const today = localDate(now, zone);
  return { from: new Date(now.getTime() - DAY_MS), to: new Date(Date.parse(`${shiftDate(today, AHEAD_DAYS)}T00:00:00Z`)) };
}

/** Записує зайнятість одного календаря заново: що зникло з телефона, зникає й тут. */
async function store(db: Db, now: Date, link: CalendarLink, text: string, zone: string): Promise<boolean> {
  const { from, to } = span(now, zone);
  const list = readIcs(text, from, to, zone);
  if (!list) return false;
  // UID теж буває балакучим («співбесіда-моно@…»), тож у базу лише його відбиток.
  const rows = list.map((o) => ({
    linkId: link.id,
    uid: hashToken(o.uid),
    startsAt: o.startsAt,
    endsAt: o.endsAt,
    allDay: o.allDay,
    // Режим «зайнято»: назва не доходить до бази взагалі.
    title: link.shareMode === "TITLES" ? o.title || null : null,
  }));
  await db.$transaction([
    db.externalEvent.deleteMany({ where: { linkId: link.id } }),
    db.externalEvent.createMany({ data: rows, skipDuplicates: true }),
    db.calendarLink.update({ where: { id: link.id }, data: { syncedAt: now, brokenAt: null } }),
  ]);
  return true;
}

/**
 * Підʼєднати календар за посиланням. Спершу читаємо: кривий чи закритий календар не зберігаємо,
 * людина одразу бачить, що посилання не те.
 */
export async function addIcsLink(
  db: Db,
  now: Date,
  actor: Member,
  input: { url: string; label: string; shareMode: ShareMode },
  fetchIcs: IcsFetch,
  sealer: Sealer,
): Promise<{ id: string }> {
  const url = normalizeIcsUrl(input.url);
  const label = input.label.trim().slice(0, LINK_LABEL_MAX);
  if (!url || !label) throw invalid();
  if ((await db.calendarLink.count({ where: { membershipId: actor.id } })) >= LINKS_MAX) throw invalid();
  const fetched = await fetchIcs(url);
  if (!("text" in fetched) || !readIcs(fetched.text, now, now, actor.space.timezone)) throw invalid();
  const link = await db.calendarLink.create({
    data: { membershipId: actor.id, source: "ICS", label, secret: sealer.seal(url), shareMode: input.shareMode },
  });
  await store(db, now, link, fetched.text, actor.space.timezone);
  return { id: link.id };
}

export async function removeLink(db: Db, _now: Date, actor: Member, linkId: string): Promise<void> {
  if (!isUuid(linkId)) throw notFound();
  const { count } = await db.calendarLink.deleteMany({ where: { id: linkId, membershipId: actor.id } });
  if (!count) throw notFound();
}

/**
 * Один прохід worker: календарі, які давно не оновлювали. Закритий (401, 403, 404, 410) позначаємо
 * і більше не чіпаємо, доки людина не підʼєднає знову; збій мережі — спробуємо наступного разу.
 */
export async function syncPhoneCalendars(db: Db, now: Date, fetchIcs: IcsFetch, sealer: Sealer, limit = 20): Promise<number> {
  const due = await db.calendarLink.findMany({
    where: {
      source: "ICS",
      brokenAt: null,
      membership: { leftAt: null, space: { deletedAt: null } },
      OR: [{ syncedAt: null }, { syncedAt: { lte: new Date(now.getTime() - SYNC_EVERY_MS) } }],
    },
    include: { membership: { select: { space: { select: { timezone: true } } } } },
    orderBy: { syncedAt: { sort: "asc", nulls: "first" } },
    take: limit,
  });
  for (const link of due) {
    const fetched = await fetchIcs(sealer.unseal(link.secret));
    if ("text" in fetched && (await store(db, now, link, fetched.text, link.membership.space.timezone))) continue;
    if ("failed" in fetched && fetched.failed === "gone") await db.calendarLink.update({ where: { id: link.id }, data: { brokenAt: now } });
    // Інший збій: позначаємо спробу, щоб не стукати щохвилини.
    else await db.calendarLink.update({ where: { id: link.id }, data: { syncedAt: now } });
  }
  return due.length;
}

// ---------- З халабуди в телефон ----------

/**
 * Увімкнути чи вимкнути підписку Apple. Увімкнули — нове посилання (старе, якщо було, більше не діє).
 * Токен у базі лише відбитком, тож посилання показуємо один раз, щоб відкрити його в телефоні.
 */
export async function setAppleFeed(db: Db, now: Date, actor: Member, input: { on?: boolean; onlyMine?: boolean }): Promise<{ token: string | null }> {
  if (input.on === false) {
    await db.calendarFeed.deleteMany({ where: { membershipId: actor.id, target: "ICS" } });
    return { token: null };
  }
  if (input.on === true) {
    const token = newToken();
    const data = { tokenHash: hashToken(token), onlyMine: input.onlyMine ?? false, createdAt: now };
    await db.calendarFeed.upsert({
      where: { membershipId_target: { membershipId: actor.id, target: "ICS" } },
      create: { membershipId: actor.id, target: "ICS", ...data },
      update: data,
    });
    return { token };
  }
  if (input.onlyMine !== undefined) await db.calendarFeed.updateMany({ where: { membershipId: actor.id }, data: { onlyMine: input.onlyMine } });
  return { token: null };
}

/** Текст підписки за токеном. Вимкнена підписка, хто вийшов, видалена халабуда — однакова 404. */
export async function appleFeedText(db: Db, now: Date, token: string): Promise<string> {
  if (!token || token.length > 100) throw notFound();
  const feed = await db.calendarFeed.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { membership: { include: { space: true } } },
  });
  const member = feed?.membership;
  if (!feed || feed.target !== "ICS" || !member || member.leftAt || member.space.deletedAt) throw notFound();
  const zone = member.space.timezone;
  const today = localDate(now, zone);
  const items = await phoneItems(db, member, shiftDate(today, -FEED_PAST_DAYS), shiftDate(today, FEED_AHEAD_DAYS), feed.onlyMine);
  return writeIcs(items, now, zone);
}
