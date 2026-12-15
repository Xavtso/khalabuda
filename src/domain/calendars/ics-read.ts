import ICAL from "ical.js";
import { isTimeZone, zonedInstant } from "../time";

// Календар з телефона за посиланням (Apple, Outlook, будь-який ICS). Повтори, винятки й пояси
// розгортає ical.js: правила RFC 5545 надто широкі, щоб писати їх руками.

export interface ExternalOccurrence {
  uid: string;
  startsAt: Date;
  endsAt: Date;
  allDay: boolean;
  /** Як у календарі. Чи зберігати її, вирішує той, хто кличе: у режимі «зайнято» — ні. */
  title: string;
}

// Щоденна подія з 2010 року — кілька тисяч кроків до сьогодні; більше вже щось не те з файлом.
const STEPS_MAX = 20_000;
const OCCURRENCES_MAX = 2_000;
const TITLE_MAX = 120;

const pad = (n: number) => String(n).padStart(2, "0");
const dayOf = (t: ICAL.Time) => `${t.year}-${pad(t.month)}-${pad(t.day)}`;

/**
 * Мить для часу з файлу. Пояс з VTIMEZONE у файлі ical.js рахує сам. Плаваючий час або пояс без опису
 * читаємо в поясі з TZID (якщо Intl його знає) чи в поясі халабуди.
 */
function instantOf(t: ICAL.Time, zone: string): Date {
  if (t.isDate) return zonedInstant(dayOf(t), "00:00", zone);
  if (t.zone === ICAL.Timezone.utcTimezone) return t.toJSDate();
  if (t.zone && t.zone !== ICAL.Timezone.localTimezone) return new Date(t.toUnixTime() * 1000);
  return new Date(zonedInstant(dayOf(t), `${pad(t.hour)}:${pad(t.minute)}`, zone).getTime() + t.second * 1000);
}

/** Вільний час («прозорий») і скасоване не роблять людину зайнятою. */
function counts(component: ICAL.Component): boolean {
  const status = String(component.getFirstPropertyValue("status") ?? "").toUpperCase();
  const transp = String(component.getFirstPropertyValue("transp") ?? "").toUpperCase();
  return status !== "CANCELLED" && transp !== "TRANSPARENT";
}

function zoneOf(component: ICAL.Component, fallback: string): string {
  const tzid = component.getFirstProperty("dtstart")?.getParameter("tzid");
  return typeof tzid === "string" && isTimeZone(tzid) ? tzid : fallback;
}

/**
 * Події файлу, що перетинають [from, to). null — це не календар.
 * Перенесений повтор (RECURRENCE-ID) стоїть на новому місці, скасований і EXDATE пропущено.
 */
export function readIcs(text: string, from: Date, to: Date, fallbackZone: string): ExternalOccurrence[] | null {
  let root: ICAL.Component;
  try {
    root = new ICAL.Component(ICAL.parse(text));
  } catch {
    return null;
  }
  if (root.name !== "vcalendar") return null;

  // Винятки йдуть окремими VEVENT з тим самим UID: чіпляємо їх до основної події.
  const masters = new Map<string, ICAL.Event>();
  const orphans: ICAL.Event[] = [];
  const vevents = root.getAllSubcomponents("vevent");
  for (const component of vevents) {
    if (component.hasProperty("recurrence-id")) continue;
    const event = new ICAL.Event(component, { strictExceptions: false });
    if (event.uid) masters.set(event.uid, event);
  }
  for (const component of vevents) {
    if (!component.hasProperty("recurrence-id")) continue;
    const exception = new ICAL.Event(component);
    const master = masters.get(exception.uid);
    if (master) master.relateException(exception);
    else orphans.push(exception);
  }

  const list: ExternalOccurrence[] = [];
  const push = (uid: string, component: ICAL.Component, start: ICAL.Time, end: ICAL.Time | null, zone: string) => {
    if (!counts(component)) return;
    const startsAt = instantOf(start, zone);
    // Без DTEND подія на день триває день, а з часом — мить (RFC 5545, 3.6.1).
    const endsAt = end ? instantOf(end, zone) : start.isDate ? zonedInstant(dayOf(start), "00:00", zone) : startsAt;
    const realEnd = start.isDate && endsAt <= startsAt ? new Date(startsAt.getTime() + 24 * 3600_000) : endsAt;
    if (realEnd <= from || startsAt >= to) return;
    const title = String(component.getFirstPropertyValue("summary") ?? "").trim().slice(0, TITLE_MAX);
    list.push({ uid, startsAt, endsAt: realEnd, allDay: start.isDate, title });
  };

  for (const event of [...masters.values(), ...orphans]) {
    if (list.length >= OCCURRENCES_MAX) break;
    const zone = zoneOf(event.component, fallbackZone);
    if (!event.isRecurring()) {
      push(event.uid, event.component, event.startDate, event.endDate, zone);
      continue;
    }
    const iterator = event.iterator();
    for (let step = 0, next = iterator.next(); next && step < STEPS_MAX && list.length < OCCURRENCES_MAX; step++, next = iterator.next()) {
      if (instantOf(next, zone) >= to) break;
      const details = event.getOccurrenceDetails(next);
      push(event.uid, details.item.component, details.startDate, details.endDate, zone);
    }
  }
  return list;
}
