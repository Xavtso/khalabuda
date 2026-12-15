import { localDate, localTime, monthlyDate, nextWeekday, shiftDate, timeOfDay } from "./time";

// «Подія одним реченням» (розділ 4.7 плану): правила без AI. Працює й на телефоні, щоб форма
// під реченням одразу показувала, що вийшло.

export type EventRepeat = "NONE" | "WEEKLY" | "MONTHLY" | "YEARLY";

/** Що речення каже про подію. null — про це в реченні нічого. */
export interface SentenceParts {
  title: string;
  date: string | null;
  start: string | null;
  minutes: number | null;
  repeat: EventRepeat | null;
}

/** Готова подія з речення: чого в ньому немає, береться типове. */
export interface SentenceEvent {
  title: string;
  date: string;
  /** null — увесь день. */
  start: string | null;
  minutes: number | null;
  repeat: EventRepeat;
}

// Слово починається після пробілу, коми чи дужки і закінчується перед ними або розділовим знаком.
const FROM = "(?<=^|[\\s,(])";
const TO = "(?=$|[\\s,.!?;:)])";

const WEEKDAY_ON: Record<string, number> = {
  понеділок: 1, пн: 1,
  вівторок: 2, вт: 2,
  середу: 3, ср: 3,
  четвер: 4, чт: 4,
  пʼятницю: 5, пятницю: 5, пт: 5,
  суботу: 6, сб: 6,
  неділю: 7, нд: 7,
};
const EVERY_WEEKDAY: Record<string, number> = {
  щопонеділка: 1, щовівторка: 2, щосереди: 3, щочетверга: 4, щопʼятниці: 5, щопятниці: 5, щосуботи: 6, щонеділі: 7,
};
const ON_WEEKDAYS: Record<string, number> = {
  понеділках: 1, вівторках: 2, середах: 3, четвергах: 4, пʼятницях: 5, пятницях: 5, суботах: 6, неділях: 7,
};
const MONTHS = ["січня", "лютого", "березня", "квітня", "травня", "червня", "липня", "серпня", "вересня", "жовтня", "листопада", "грудня"];
const COUNT: Record<string, number> = { пів: 0.5, півтори: 1.5, одну: 1, дві: 2, два: 2, три: 3, чотири: 4, пʼять: 5 };

const words = (map: Record<string, number>) => Object.keys(map).join("|");

function hourOf(raw: string, part?: string): number | null {
  let hour = Number(raw);
  if (hour > 23) return null;
  const tail = part?.toLowerCase();
  if (tail === "вечора" && hour < 12) hour += 12;
  if (tail === "дня" && hour < 7) hour += 12;
  if (tail === "ночі" && hour === 12) hour = 0;
  return hour;
}

function clock(hourRaw: string, minuteRaw?: string, part?: string): number | null {
  const hour = hourOf(hourRaw, part);
  const minute = Number(minuteRaw ?? 0);
  if (hour === null || minute > 59) return null;
  return hour * 60 + minute;
}

/** Розбирає речення. now і zone потрібні для «завтра», «у вівторок» і «вже минуло». */
export function parseSentence(text: string, now: Date, zone: string): SentenceParts {
  // Апостроф у рідних буває будь-який; у назві лишаємо український.
  let rest = ` ${text.replace(/['’`]/g, "ʼ")} `;
  const take = (pattern: string, apply: (m: RegExpMatchArray) => boolean | void) => {
    const m = rest.match(new RegExp(FROM + pattern + TO, "iu"));
    if (!m || m.index === undefined || apply(m) === false) return;
    rest = `${rest.slice(0, m.index)} ${rest.slice(m.index + m[0].length)}`;
  };

  const today = localDate(now, zone);
  let repeat: EventRepeat | null = null;
  let weekday: number | null = null;
  let start: number | null = null;
  let minutes: number | null = null;
  let date: string | null = null;
  let shift: number | null = null;
  let monthDay: number | null = null;

  take(`(${words(EVERY_WEEKDAY)})`, (m) => {
    repeat = "WEEKLY";
    weekday = EVERY_WEEKDAY[m[1].toLowerCase()];
  });
  take(`по\\s+(${words(ON_WEEKDAYS)})`, (m) => {
    repeat = "WEEKLY";
    weekday = ON_WEEKDAYS[m[1].toLowerCase()];
  });
  take("щотижня", () => void (repeat = "WEEKLY"));
  take("щомісяця", () => void (repeat = "MONTHLY"));
  take("(?:щороку|щорічно)", () => void (repeat = "YEARLY"));

  take("на\\s+півгодини", () => void (minutes = 30));
  take(`на\\s+(?:(${words(COUNT)}|\\d+(?:[.,]\\d+)?)\\s*)?(годин[уи]?|год\\.?|хвилин[уи]?|хв\\.?)`, (m) => {
    const raw = (m[1] ?? "1").toLowerCase();
    const count = COUNT[raw] ?? Number(raw.replace(",", "."));
    minutes = Math.round(m[2].toLowerCase().startsWith("х") ? count : count * 60);
    if (!(minutes > 0)) return false;
  });
  take("(?:з|із|від)\\s+(\\d{1,2})(?:[:.](\\d{2}))?\\s+до\\s+(\\d{1,2})(?:[:.](\\d{2}))?", (m) => {
    const [from, till] = [clock(m[1], m[2]), clock(m[3], m[4])];
    if (from === null || till === null || from === till) return false;
    start = from;
    minutes = till > from ? till - from : till + 1440 - from;
  });

  take(`(\\d{1,2})\\s+(${MONTHS.join("|")})(?:\\s+(\\d{4}))?(?:\\s*р(?:оку|\\.)?)?`, (m) => {
    const month = MONTHS.indexOf(m[2].toLowerCase()) + 1;
    const year = m[3] ? Number(m[3]) : Number(today.slice(0, 4));
    const found = exactDate(year, month, Number(m[1]));
    if (!found) return false;
    date = !m[3] && found < today ? exactDate(year + 1, month, Number(m[1])) : found;
  });
  // «о 9.30» — це час, а не 9 березня.
  take("(?<!(?:^|\\s)(?:о|об|на|з|із|від|до)\\s+)(\\d{1,2})\\.(\\d{1,2})(?:\\.(\\d{4}|\\d{2}))?", (m) => {
    const year = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : Number(today.slice(0, 4));
    const found = exactDate(year, Number(m[2]), Number(m[1]));
    if (!found) return false;
    date = !m[3] && found < today ? exactDate(year + 1, Number(m[2]), Number(m[1])) : found;
  });
  take("(\\d{1,2})(?:-?го)?\\s+числа", (m) => {
    const day = Number(m[1]);
    if (day < 1 || day > 31) return false;
    monthDay = day;
  });

  if (start === null) {
    take("(?:о|об|на)\\s+(\\d{1,2})(?:[:.](\\d{2}))?(?:\\s+(ранку|вечора|дня|ночі))?", (m) => {
      start = clock(m[1], m[2], m[3]);
      if (start === null) return false;
    });
  }
  if (start === null) {
    take("(?:в|у)?\\s*(\\d{1,2}):(\\d{2})", (m) => {
      start = clock(m[1], m[2]);
      if (start === null) return false;
    });
  }

  take("післязавтра", () => void (shift = 2));
  take("завтра", () => void (shift = 1));
  take("сьогодні", () => void (shift = 0));
  take(`(?:в|у|во)\\s+(${words(WEEKDAY_ON)})`, (m) => void (weekday = WEEKDAY_ON[m[1].toLowerCase()]));

  const startTime = start === null ? null : timeOfDay(start);
  if (!date && shift !== null) date = shiftDate(today, shift);
  if (!date && monthDay !== null) {
    const [year, month] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
    date = monthlyDate(year, month, monthDay);
    if (date < today) date = month === 12 ? monthlyDate(year + 1, 1, monthDay) : monthlyDate(year, month + 1, monthDay);
  }
  if (!date && weekday !== null) {
    date = nextWeekday(today, weekday);
    // «У вівторок о 9», коли сьогодні вівторок і вже по девʼятій, — наступного тижня.
    if (date === today && startTime && startTime <= localTime(now, zone)) date = shiftDate(date, 7);
  }

  return { title: titleOf(rest), date, start: startTime, minutes, repeat };
}

function exactDate(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1) return null;
  const date = monthlyDate(year, month, day);
  return Number(date.slice(8, 10)) === day ? date : null;
}

function titleOf(rest: string): string {
  const title = rest
    .replace(/\s+/g, " ")
    .replace(/\s+([,.!?;:])/g, "$1")
    .replace(/^[\s,.;:—–-]+|[\s,.;:—–-]+$/g, "");
  return title.charAt(0).toUpperCase() + title.slice(1);
}

/**
 * Подія з речення, як її покаже форма. Без часу — увесь день, без тривалості — година.
 * Без дня: сьогодні, а якщо ця година вже минула — завтра.
 */
export function eventFromSentence(text: string, now: Date, zone: string): SentenceEvent {
  const parts = parseSentence(text, now, zone);
  const today = localDate(now, zone);
  const date = parts.date ?? (parts.start && parts.start <= localTime(now, zone) ? shiftDate(today, 1) : today);
  return {
    title: parts.title,
    date,
    start: parts.start,
    minutes: parts.start ? (parts.minutes ?? 60) : null,
    repeat: parts.repeat ?? "NONE",
  };
}
