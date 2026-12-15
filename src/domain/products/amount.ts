// Кількість і рядок покупки. Без залежностей від сервера: той самий текст показує й форма «У списку буде».

export const UNITS = ["пачка", "шт", "кг", "л", "банка"] as const;
export type Unit = (typeof UNITS)[number];

export const AMOUNT_MAX = 99;
export const NAME_MAX = 60;
export const DETAILS_MAX = 120;
export const BRAND_MAX = 60;

const FORMS: Record<Unit, [string, string, string]> = {
  пачка: ["пачка", "пачки", "пачок"],
  шт: ["шт", "шт", "шт"],
  кг: ["кг", "кг", "кг"],
  л: ["л", "л", "л"],
  банка: ["банка", "банки", "банок"],
};

export function isUnit(value: string): value is Unit {
  return (UNITS as readonly string[]).includes(value);
}

/** «1 пачка», «2 пачки», «5 пачок». */
export function unitForm(unit: Unit, n: number): string {
  const d = n % 10;
  const h = n % 100;
  if (d === 1 && h !== 11) return FORMS[unit][0];
  if (d > 1 && d < 5 && (h < 12 || h > 14)) return FORMS[unit][1];
  return FORMS[unit][2];
}

/** Кількість без одиниці — просто число штук. Одна штука без одиниці нічого не каже, тож її не пишемо. */
export function quantity(amount: number | null, unit: string | null): string {
  if (!amount) return "";
  if (unit && isUnit(unit)) return `${amount} ${unitForm(unit, amount)}`;
  return amount > 1 ? `${amount} шт` : "";
}

/** Другий рядок у списку: «2 пачки, 72%, по 400 г, Лугове». */
export function itemDetails(item: { amount: number | null; unit: string | null; details: string | null; brand: string | null }): string {
  return [quantity(item.amount, item.unit), item.details?.trim(), item.brand?.trim()].filter(Boolean).join(", ");
}
