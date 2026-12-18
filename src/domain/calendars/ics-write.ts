// Халабуда в календар телефона (підписка Apple й інших). Кожен повтор — окремий VEVENT у UTC:
// так не треба описувати пояс через VTIMEZONE, а скасовані й перенесені дні виходять самі собою.

export interface IcsItem {
  uid: string;
  startsAt: Date;
  endsAt: Date;
  /** Для події на весь день — дні в поясі халабуди, кінець не включно. */
  allDay: { start: string; end: string } | null;
  title: string;
  place: string | null;
}

const CRLF = "\r\n";

const stamp = (at: Date) => at.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const day = (date: string) => date.replaceAll("-", "");

/** RFC 5545, 3.3.11: коми, крапки з комою, зворотні скісні й переноси екрануємо. */
function text(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Рядки довші за 75 байтів переносимо, не розриваючи літеру: кирилиця — два байти. */
function fold(line: string): string {
  const parts: string[] = [];
  let current = "";
  let bytes = 0;
  for (const char of line) {
    const size = Buffer.byteLength(char);
    // Перший рядок до 75 байтів, наступні мають пробіл на початку, тож до 74.
    if (bytes + size > (parts.length ? 74 : 75)) {
      parts.push(current);
      current = "";
      bytes = 0;
    }
    current += char;
    bytes += size;
  }
  parts.push(current);
  return parts.join(`${CRLF} `);
}

export function writeIcs(items: IcsItem[], now: Date, zone: string): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Khalabuda//UK",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Халабуда",
    `X-WR-TIMEZONE:${zone}`,
    // Підказка календарю перечитувати щогодини; Apple все одно вирішує сам.
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
  ];
  for (const item of items) {
    lines.push("BEGIN:VEVENT", `UID:${item.uid}`, `DTSTAMP:${stamp(now)}`);
    if (item.allDay) lines.push(`DTSTART;VALUE=DATE:${day(item.allDay.start)}`, `DTEND;VALUE=DATE:${day(item.allDay.end)}`);
    else lines.push(`DTSTART:${stamp(item.startsAt)}`, `DTEND:${stamp(item.endsAt)}`);
    lines.push(`SUMMARY:${text(item.title)}`);
    if (item.place) lines.push(`LOCATION:${text(item.place)}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join(CRLF) + CRLF;
}
