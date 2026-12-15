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
