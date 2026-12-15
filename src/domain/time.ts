// Єдине місце, де живуть часові пояси. У базі UTC, «сьогодні» рахуємо в поясі халабуди.

export const DEFAULT_TIMEZONE = "Europe/Kyiv";

export const DAY_MS = 24 * 60 * 60 * 1000;

export function addDays(at: Date, days: number): Date {
  return new Date(at.getTime() + days * DAY_MS);
}

/** «Вівторок, 15 грудня» у поясі халабуди. */
export function formatDayTitle(now: Date, timeZone: string): string {
  const text = new Intl.DateTimeFormat("uk-UA", { weekday: "long", day: "numeric", month: "long", timeZone }).format(now);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export const HOUR_MS = 60 * 60 * 1000;

/** Найближча ціла година не раніше за at. */
export function ceilToHour(at: Date): Date {
  return new Date(Math.ceil(at.getTime() / HOUR_MS) * HOUR_MS);
}

// ---------- Дні в поясі халабуди ----------
// День без часу живе рядком «2026-12-15»: так його не зсуне жоден пояс.

export const MINUTE_MS = 60 * 1000;

interface ZonedParts {
  date: string;
  hour: number;
  minute: number;
}

const partsFormat = new Map<string, Intl.DateTimeFormat>();

function zoned(at: Date, timeZone: string): ZonedParts {
  let format = partsFormat.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    partsFormat.set(timeZone, format);
  }
  const p = Object.fromEntries(format.formatToParts(at).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), minute: Number(p.minute) };
}

/** Сьогоднішній день халабуди. */
export function localDate(at: Date, timeZone: string): string {
  return zoned(at, timeZone).date;
}

/** «20:30» за часом халабуди. */
export function localTime(at: Date, timeZone: string): string {
  const { hour, minute } = zoned(at, timeZone);
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export function shiftDate(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** 1 — понеділок, 7 — неділя. */
export function weekdayOf(date: string): number {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

/** Мить, коли в халабуді настає date о time. Переведення годинників враховано. */
export function zonedInstant(date: string, time: string, timeZone: string): Date {
  const wanted = Date.parse(`${date}T${time}:00Z`);
  let guess = wanted;
  // Два кроки: зсув поясу біля переведення годинників може змінитися після першого.
  for (let i = 0; i < 2; i++) {
    const seen = zoned(new Date(guess), timeZone);
    const seenMs = Date.parse(`${seen.date}T${String(seen.hour).padStart(2, "0")}:${String(seen.minute).padStart(2, "0")}:00Z`);
    guess += wanted - seenMs;
  }
  return new Date(guess);
}

/** Колонка @db.Date приходить як північ UTC. */
export function dateFromDb(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export function dateToDb(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

export function isDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && dateFromDb(dateToDb(value)) === value;
}

/**
 * Тихі години «22:00–08:00» за часом халабуди. Зараз тихо: мить, коли вони скінчаться; інакше null.
 * Межі можуть переходити через північ.
 */
export function quietUntil(now: Date, timeZone: string, from: string | null, to: string | null): Date | null {
  if (!from || !to || from === to) return null;
  const time = localTime(now, timeZone);
  const today = localDate(now, timeZone);
  const overnight = from > to;
  const quiet = overnight ? time >= from || time < to : time >= from && time < to;
  if (!quiet) return null;
  const endDay = overnight && time >= from ? shiftDate(today, 1) : today;
  return zonedInstant(endDay, to, timeZone);
}

// ---------- Підписи днів ----------

const MONTHS = ["січня", "лютого", "березня", "квітня", "травня", "червня", "липня", "серпня", "вересня", "жовтня", "листопада", "грудня"];
const WEEKDAYS = ["понеділок", "вівторок", "середа", "четвер", "пʼятниця", "субота", "неділя"];
const WEEKDAYS_ON = ["понеділок", "вівторок", "середу", "четвер", "пʼятницю", "суботу", "неділю"];

/** «16 грудня». */
export function dayOfMonth(date: string): string {
  return `${Number(date.slice(8, 10))} ${MONTHS[Number(date.slice(5, 7)) - 1]}`;
}

function nearby(date: string, today: string): "today" | "tomorrow" | "yesterday" | "week" | null {
  if (date === today) return "today";
  if (date === shiftDate(today, 1)) return "tomorrow";
  if (date === shiftDate(today, -1)) return "yesterday";
  if (date > today && date <= shiftDate(today, 6)) return "week";
  return null;
}

/** «сьогодні», «завтра», «субота», «22 грудня». */
export function dayName(date: string, today: string): string {
  const near = nearby(date, today);
  if (near === "today") return "сьогодні";
  if (near === "tomorrow") return "завтра";
  if (near === "yesterday") return "учора";
  if (near === "week") return WEEKDAYS[weekdayOf(date) - 1];
  return dayOfMonth(date);
}

/** «сьогодні», «завтра», «у суботу», «22 грудня»: коли щось буде. */
export function dayWhen(date: string, today: string): string {
  return nearby(date, today) === "week" ? `у ${WEEKDAYS_ON[weekdayOf(date) - 1]}` : dayName(date, today);
}

/** «на сьогодні», «на суботу», «на 22 грудня». */
export function dayFor(date: string, today: string): string {
  const near = nearby(date, today);
  if (near === "week") return `на ${WEEKDAYS_ON[weekdayOf(date) - 1]}`;
  return `на ${dayName(date, today)}`;
}

/**
 * Третій чип «Коли» після «Сьогодні» й «Завтра»: найближча субота.
 * Коли субота — це сьогодні чи завтра, беремо післязавтра, щоб чипи не повторювались.
 */
export function weekendChoice(today: string): string {
  const saturday = shiftDate(today, (6 - weekdayOf(today) + 7) % 7);
  return saturday <= shiftDate(today, 1) ? shiftDate(today, 2) : saturday;
}

export function weekdayTitle(date: string): string {
  const name = WEEKDAYS[weekdayOf(date) - 1];
  return name.charAt(0).toUpperCase() + name.slice(1);
}
