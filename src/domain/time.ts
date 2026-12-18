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

/** Скільки днів від from до to: завтра — 1, учора — −1. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/** 1 — понеділок, 7 — неділя. */
export function weekdayOf(date: string): number {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

/** Перше число місяця, що на back місяців раніше за місяць date: «2026-12-15», 5 → «2026-07-01». */
export function monthStart(date: string, back = 0): string {
  const index = Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1 - back;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}-01`;
}

/** Чи знає Intl такий пояс: «Europe/Kyiv» так, «FLE Standard Time» ні. */
export function isTimeZone(name: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: name });
    return true;
  } catch {
    return false;
  }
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

const WEEKDAYS_UNTIL = ["понеділка", "вівторка", "середи", "четверга", "пʼятниці", "суботи", "неділі"];

/** «до четверга»: до якого дня щось краще встигнути. */
export function untilWeekday(date: string): string {
  return `до ${WEEKDAYS_UNTIL[weekdayOf(date) - 1]}`;
}

export function weekdayTitle(date: string): string {
  const name = WEEKDAYS[weekdayOf(date) - 1];
  return name.charAt(0).toUpperCase() + name.slice(1);
}

// ---------- Повтор ----------

export interface RepeatRule {
  freq: "DAILY" | "WEEKLY" | "MONTHLY";
  /** 1 — понеділок … 7 — неділя, лише для WEEKLY. */
  weekdays: number[];
  /** Лише для MONTHLY. 31 у короткому місяці — останній день. */
  monthDay: number | null;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** День місяця за правилом у цьому році й місяці: «31-го» в лютому стає 28-м чи 29-м. */
export function monthlyDate(year: number, month: number, day: number): string {
  const d = Math.min(day, daysInMonth(year, month));
  return `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Перший день за розкладом, не раніший за date. */
export function firstOnOrAfter(rule: RepeatRule, date: string): string {
  if (rule.freq === "DAILY") return date;
  if (rule.freq === "WEEKLY") {
    for (let i = 0; i < 7; i++) {
      const d = shiftDate(date, i);
      if (rule.weekdays.includes(weekdayOf(d))) return d;
    }
    throw new Error("тижневий повтор без днів");
  }
  const day = rule.monthDay ?? Number(date.slice(8, 10));
  let year = Number(date.slice(0, 4));
  let month = Number(date.slice(5, 7));
  for (;;) {
    const d = monthlyDate(year, month, day);
    if (d >= date) return d;
    month += 1;
    if (month > 12) [year, month] = [year + 1, 1];
  }
}

/** Перший день за розкладом строго після date. */
export function nextAfter(rule: RepeatRule, date: string): string {
  return firstOnOrAfter(rule, shiftDate(date, 1));
}

const EVERY_WEEKDAY = ["щопонеділка", "щовівторка", "щосереди", "щочетверга", "щопʼятниці", "щосуботи", "щонеділі"];

/** «Щовівторка й щопʼятниці», «Щодня», «Щомісяця, 31-го». */
export function scheduleText(rule: RepeatRule): string {
  let text: string;
  if (rule.freq === "DAILY") text = "щодня";
  else if (rule.freq === "MONTHLY") text = `щомісяця, ${rule.monthDay}-го`;
  else {
    const days = [...rule.weekdays].sort((a, b) => a - b).map((d) => EVERY_WEEKDAY[d - 1]);
    text = days.length > 1 ? `${days.slice(0, -1).join(", ")} й ${days[days.length - 1]}` : days[0];
  }
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const WEEKDAYS_SHORT = ["пн", "вт", "ср", "чт", "пт", "сб", "нд"];

/** «сьогодні», «завтра», «пт 18»: дні в черзі. */
export function queueDay(date: string, today: string): string {
  if (date === today) return "сьогодні";
  if (date === shiftDate(today, 1)) return "завтра";
  return `${WEEKDAYS_SHORT[weekdayOf(date) - 1]} ${Number(date.slice(8, 10))}`;
}

/** «пт, 11 грудня»: коли зробили. */
export function pastDay(date: string): string {
  return `${WEEKDAYS_SHORT[weekdayOf(date) - 1]}, ${dayOfMonth(date)}`;
}

const MONTHS_SHORT = ["січ", "лют", "бер", "квіт", "трав", "черв", "лип", "серп", "вер", "жовт", "лист", "груд"];

/** «вт 15»: дні в попередньому перегляді черги у формі, де «сьогодні» не пишемо. */
export function weekdayDay(date: string): string {
  return `${WEEKDAYS_SHORT[weekdayOf(date) - 1]} ${Number(date.slice(8, 10))}`;
}

/** «15 груд»: щомісячна черга у формі. */
export function monthDay(date: string): string {
  return `${Number(date.slice(8, 10))} ${MONTHS_SHORT[Number(date.slice(5, 7)) - 1]}`;
}

// ---------- Події календаря ----------

/** Найближчий weekday (1 — понеділок), не раніший за date. */
export function nextWeekday(date: string, weekday: number): string {
  return shiftDate(date, (weekday - weekdayOf(date) + 7) % 7);
}

export interface EventRule {
  freq: "WEEKLY" | "MONTHLY" | "YEARLY";
  /** Лише для WEEKLY. Порожньо — день тижня першого разу. */
  weekdays: number[];
}

function monthsBetween(from: string, to: string): [number, number][] {
  const months: [number, number][] = [];
  let [year, month] = [Number(from.slice(0, 4)), Number(from.slice(5, 7))];
  const [lastYear, lastMonth] = [Number(to.slice(0, 4)), Number(to.slice(5, 7))];
  while (year < lastYear || (year === lastYear && month <= lastMonth)) {
    months.push([year, month]);
    month += 1;
    if (month > 12) [year, month] = [year + 1, 1];
  }
  return months;
}

/**
 * Дні, коли подія з першим днем first буває в межах [from, to].
 * Щомісяця 31-го в короткому місяці — останній день, щороку 29 лютого — 28-го: так рідні не пропустять дату.
 */
export function eventDays(rule: EventRule | null, first: string, from: string, to: string): string[] {
  const start = from > first ? from : first;
  if (start > to) return [];
  if (!rule) return first >= from && first <= to ? [first] : [];
  const days: string[] = [];
  if (rule.freq === "WEEKLY") {
    const weekdays = rule.weekdays.length ? rule.weekdays : [weekdayOf(first)];
    for (let d = start; d <= to; d = shiftDate(d, 1)) if (weekdays.includes(weekdayOf(d))) days.push(d);
    return days;
  }
  const day = Number(first.slice(8, 10));
  const month = Number(first.slice(5, 7));
  for (const [y, m] of monthsBetween(start, to)) {
    if (rule.freq === "YEARLY" && m !== month) continue;
    const d = monthlyDate(y, m, day);
    if (d >= start && d <= to) days.push(d);
  }
  return days;
}

/** Мить через minutes хвилин. */
export function addMinutes(at: Date, minutes: number): Date {
  return new Date(at.getTime() + minutes * MINUTE_MS);
}

/** «14:00» → 840. */
export function minutesOfDay(time: string): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

/** 840 → «14:00». Після північ лічба йде по колу. */
export function timeOfDay(minutes: number): string {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** «Пʼятниця, 18 грудня»: заголовок дня в календарі. */
export function dayHeading(date: string, today: string): string {
  if (date === today) return "Сьогодні";
  if (date === shiftDate(today, 1)) return "Завтра";
  return `${weekdayTitle(date)}, ${dayOfMonth(date)}`;
}

/** Понеділок тижня, у якому date. */
export function weekStart(date: string): string {
  return shiftDate(date, 1 - weekdayOf(date));
}

const MONTH_TITLES = ["Січень", "Лютий", "Березень", "Квітень", "Травень", "Червень", "Липень", "Серпень", "Вересень", "Жовтень", "Листопад", "Грудень"];

/** «грудень»: «за грудень» у статистиці. */
export function monthName(date: string): string {
  return MONTH_TITLES[Number(date.slice(5, 7)) - 1].toLowerCase();
}

/** «Грудень 2026»: заголовок місяця в календарику форми. */
export function monthTitle(date: string): string {
  return `${MONTH_TITLES[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;
}

/** Перше число сусіднього місяця: step = 1 — наступний, -1 — попередній. */
export function shiftMonth(date: string, step: number): string {
  const index = Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1 + step;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}-01`;
}
