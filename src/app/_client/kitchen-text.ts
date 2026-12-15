// Тексти й кроки кухні, спільні для запасів, термінів і рецептів.

import type { Place, ProductKind, TrackedKind } from "./data";

export const PLACE_NAMES: Record<Place, string> = { FRIDGE: "Холодильник", SHELF: "Шафа", FREEZER: "Морозилка" };

/** «Терміни продуктів»: назва, підпис і картинка кожного типу. */
export const KINDS: Record<TrackedKind, { title: string; note: string; picture: string; short: string }> = {
  MEAT: { title: "Мʼясо й курка", note: "сирі", picture: "meat", short: "Мʼясо" },
  FISH: { title: "Риба", note: "сира", picture: "fish", short: "Риба" },
  COOKED: { title: "Готові страви", note: "борщ, залишки", picture: "pan", short: "Готове" },
  BREAD: { title: "Хліб", note: "", picture: "bread", short: "Хліб" },
  DAIRY: { title: "Молочне", note: "молоко, сметана", picture: "milk", short: "Молочне" },
  PRODUCE: { title: "Овочі й зелень", note: "", picture: "carrot", short: "Овочі" },
  HARD_CHEESE: { title: "Твердий сир", note: "відкритий", picture: "cheese", short: "Твердий сир" },
  EGGS: { title: "Яйця", note: "", picture: "egg", short: "Яйця" },
};

export const isTracked = (kind: ProductKind | undefined): kind is TrackedKind => !!kind && kind in KINDS;

export const EAT_DAYS_MAX = 56;

/** «1 день», «3 дні», «5 днів», а від двох тижнів цілими тижнями: «3 тижні». */
export function daysText(n: number): string {
  if (n >= 14 && n % 7 === 0) {
    const weeks = n / 7;
    return `${weeks} ${weeks < 5 ? "тижні" : "тижнів"}`;
  }
  const d = n % 10;
  const h = n % 100;
  if (d === 1 && h !== 11) return `${n} день`;
  if (d > 1 && d < 5 && (h < 12 || h > 14)) return `${n} дні`;
  return `${n} днів`;
}

// Степер днів: до двох тижнів по дню, далі тижнями.
export const fewerDays = (v: number, min: number) => Math.max(min, v > 14 ? v - 7 : v - 1);
export const moreDays = (v: number) => (v >= 14 ? Math.min(EAT_DAYS_MAX, v + 7) : v + 1);
