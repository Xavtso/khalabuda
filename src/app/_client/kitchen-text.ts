// Тексти й кроки кухні, спільні для запасів, термінів і рецептів.

import { weekdayOf } from "@/domain/time";
import type { DishState, Meal, Place, PlanKind, ProductKind, TrackedKind } from "./data";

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

// ---------- Меню ----------

export const MEALS: Meal[] = ["BREAKFAST", "LUNCH", "DINNER"];
export const MEAL_NAMES: Record<Meal, string> = { BREAKFAST: "Сніданок", LUNCH: "Обід", DINNER: "Вечеря" };
export const MEAL_PLURAL: Record<Meal, string> = { BREAKFAST: "Сніданки", LUNCH: "Обіди", DINNER: "Вечері" };
/** «Хто готує вечерю». */
export const MEAL_WHAT: Record<Meal, string> = { BREAKFAST: "сніданок", LUNCH: "обід", DINNER: "вечерю" };

const WEEKDAY_SHORT = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Нд"];

/** «Вт» і «15» для рядка тижня. */
export const weekdayShort = (date: string) => WEEKDAY_SHORT[weekdayOf(date) - 1];
export const dayNumber = (date: string) => String(Number(date.slice(8, 10)));

/** Замовлення, залишки й «спитати всіх»: як показувати день без страви. */
export const KIND_ROWS: Partial<Record<PlanKind, { title: string; note: string }>> = {
  ORDER: { title: "Замовляємо", note: "готувати не треба" },
  LEFTOVERS: { title: "Залишки", note: "доїсти, що є" },
  ASK: { title: "Спитати всіх", note: "бот запитає напередодні" },
};

export type Tone = "have" | "miss" | "muted";

/** «Усе є», «Бракує 2» або «капуста в покупках». */
export function dishNote(dish: DishState): { text: string; tone: Tone } {
  if (dish.haveAll) return { text: "Усе є", tone: "have" };
  if (dish.missing > 0) return { text: `Бракує ${dish.missing}`, tone: "miss" };
  return { text: `${dish.listed.join(", ").toLocaleLowerCase("uk")} в покупках`, tone: "muted" };
}

export const TONE_CLASS: Record<Tone, string> = { have: "text-have", miss: "text-miss", muted: "text-muted" };

/** «Паста чи деруни?»: перші слова назв, як кажуть удома. */
export function choiceTitle(titles: string[]): string {
  const words = titles.map((t, i) => {
    const first = t.trim().split(/\s+/)[0];
    return i === 0 ? first : first.toLocaleLowerCase("uk");
  });
  if (words.length === 1) return `${words[0]}?`;
  return `${words.slice(0, -1).join(", ")} чи ${words[words.length - 1]}?`;
}

/** «дні»: 1 день, 2 дні, 5 днів. */
export function daysWord(n: number): string {
  const tens = n % 100;
  const last = n % 10;
  if (tens >= 11 && tens <= 14) return "днів";
  if (last === 1) return "день";
  if (last >= 2 && last <= 4) return "дні";
  return "днів";
}
