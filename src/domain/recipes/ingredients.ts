// Рядок продукту в рецепті: «сметана 200 г», «2 яйця», «зелень за бажанням».
// Без залежностей від сервера: той самий розбір робить форма, коли людина дописує продукт.

import { findInCatalog } from "../products/catalog";

export interface IngredientLine {
  name: string;
  amount: number | null;
  unit: string | null;
  optional: boolean;
}

export const INGREDIENT_NAME_MAX = 60;
export const UNIT_MAX = 12;
export const INGREDIENTS_MAX = 60;
export const AMOUNT_LIMIT = 100_000;

// Одна одиниця, кілька написань. Ключ — як пишемо на екрані.
const UNIT_FORMS: [string, RegExp][] = [
  ["г", /^(г|гр|грам|грами|грамів)$/],
  ["кг", /^(кг|кілограм|кілограми|кілограмів)$/],
  ["мл", /^(мл|мілілітр|мілілітри|мілілітрів)$/],
  ["л", /^(л|літр|літри|літрів)$/],
  ["шт", /^(шт|штука|штуки|штук)$/],
  ["ст. л.", /^(ст\.?\s?л|ст\.?\s?ложк[аи]|столов(а|і|их) лож(ка|ки|ок))$/],
  ["ч. л.", /^(ч\.?\s?л|ч\.?\s?ложк[аи]|чайн(а|і|их) лож(ка|ки|ок))$/],
  ["ложки", /^(ложка|ложки|ложок)$/],
  ["склянки", /^(склянка|склянки|склянок)$/],
  ["зубчики", /^(зубчик|зубчики|зубчиків)$/],
  ["пучок", /^(пучок|пучки|пучків)$/],
  ["пачки", /^(пачка|пачки|пачок)$/],
  ["банки", /^(банка|банки|банок)$/],
  ["дрібка", /^(дрібка|щіпка|щіпки)$/],
];

const UNIT_WORD = String.raw`(?:ст\.?\s?л|ч\.?\s?л|[а-яіїєґʼ]+)\.?`;
const NUMBER = String.raw`(\d+(?:[.,]\d+)?(?:\/\d+)?|½|¼|¾)`;

function unitOf(raw: string | undefined): string | null | undefined {
  if (!raw) return null;
  const word = raw.toLocaleLowerCase("uk").replace(/\.$/, "").trim();
  return UNIT_FORMS.find(([, re]) => re.test(word))?.[0];
}

function numberOf(raw: string): number {
  if (raw === "½") return 0.5;
  if (raw === "¼") return 0.25;
  if (raw === "¾") return 0.75;
  const [top, bottom] = raw.replace(",", ".").split("/");
  return bottom ? Number(top) / Number(bottom) : Number(top);
}

const capital = (text: string) => text.charAt(0).toLocaleUpperCase("uk") + text.slice(1);

// Родовий відмінок назад у називний: «200 г сметани», «склянка молока», «2 ложки олії».
const ENDINGS: [RegExp, string][] = [
  [/и$/u, "а"],
  [/і$/u, "я"],
  [/ї$/u, "я"],
  [/а$/u, "о"],
  [/у$/u, ""],
  [/я$/u, "ь"],
  [/ів$/u, "и"],
  [/ей$/u, "і"],
  [/ок$/u, "ки"],
];

/** Назва з довідника, якщо після числа стоїть родовий відмінок; інакше як є. */
function nominative(name: string): string {
  if (findInCatalog(name)) return name;
  const [first, ...rest] = name.split(" ");
  for (const [ending, swap] of ENDINGS) {
    if (!ending.test(first)) continue;
    const word = first.replace(ending, swap);
    for (const guess of [[word, ...rest].join(" "), word]) {
      const entry = findInCatalog(guess);
      if (entry) return entry.name;
    }
  }
  return name;
}

/**
 * Назва продукту без жирності й дужок: «Сметана 20%» і «сметана» — той самий продукт (T17).
 * Відсоток лишається в рецепті лише як підказка, яку людина й так бачить у кроках.
 */
export function ingredientName(raw: string): string {
  return raw
    .replace(/\([^)]*\)/g, " ")
    .replace(/\d+(?:[.,]\d+)?\s*%/g, " ")
    .replace(/[\s,;:—–-]+$/g, "")
    .replace(/^[\s,;:—–•*-]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Розбирає рядок як людина: кількість і одиниця після назви («сметана 200 г»), перед нею («200 г сметани»)
 * або без них («сіль»). «за бажанням» — необовʼязковий продукт, «за смаком» — без кількості.
 * Без одиниці число — це штуки, як у формі «Новий рецепт».
 */
export function parseIngredient(text: string): IngredientLine | null {
  let rest = text.replace(/['’`]/g, "ʼ").replace(/\s+/g, " ").trim();
  if (!rest) return null;
  const optional = /\(?\s*за бажанням\s*\)?/iu.test(rest);
  rest = rest.replace(/\(?\s*за (бажанням|смаком)\s*\)?/giu, " ").replace(/\s+/g, " ").trim();

  let amount: number | null = null;
  let unit: string | null = null;
  const after = rest.match(new RegExp(String.raw`^(.*?)[\s,—–:-]+${NUMBER}(?:\s*-\s*\d+)?\s*(${UNIT_WORD})?$`, "iu"));
  const before = rest.match(new RegExp(String.raw`^${NUMBER}(?:\s*-\s*\d+)?\s*(${UNIT_WORD})?\s+(.+)$`, "iu"));
  if (after && after[1] && unitOf(after[3]) !== undefined) {
    rest = after[1];
    amount = numberOf(after[2]);
    unit = unitOf(after[3]) ?? "шт";
  } else if (before && unitOf(before[2]) !== undefined) {
    amount = numberOf(before[1]);
    unit = unitOf(before[2]) ?? "шт";
    rest = nominative(ingredientName(before[3]));
  } else if (before && before[2]) {
    // «2 яйця»: слово після числа — сам продукт, а не одиниця.
    amount = numberOf(before[1]);
    unit = "шт";
    rest = `${before[2]} ${before[3]}`;
  }

  const name = capital(ingredientName(rest)).slice(0, INGREDIENT_NAME_MAX);
  if (!name) return null;
  if (amount !== null && !(amount > 0 && amount < AMOUNT_LIMIT)) amount = null;
  return { name, amount: amount === null ? null : Math.round(amount * 100) / 100, unit: amount === null ? null : unit, optional };
}

// ---------- Порції ----------

/**
 * Кількість на інше число порцій (4.5): грами й мілілітри до десятка, штуки вгору до цілої,
 * решта до половинки. Дрібне (5 г солі) лишаємо цілим числом, щоб не стало нулем.
 */
export function scaleAmount(amount: number, unit: string | null, from: number, to: number): number {
  const exact = (amount * to) / Math.max(1, from);
  if (unit === "г" || unit === "мл") return exact >= 10 ? Math.round(exact / 10) * 10 : Math.max(1, Math.round(exact));
  if (unit === "шт" || unit === "зубчики") return Math.ceil(exact - 1e-9);
  if (unit === "кг" || unit === "л") return Math.max(0.1, Math.round(exact * 10) / 10);
  return Math.max(0.5, Math.round(exact * 2) / 2);
}

/** «530 г», «1,5 ложки», «2 шт». Без кількості — порожньо. */
export function amountText(amount: number | null, unit: string | null): string {
  if (amount === null) return "";
  const number = String(amount).replace(".", ",");
  return unit ? `${number} ${unit}` : number;
}

/** «3 порції», «5 порцій», «1 порція». */
export function portions(n: number): string {
  const d = n % 10;
  const h = n % 100;
  if (d === 1 && h !== 11) return `${n} порція`;
  if (d > 1 && d < 5 && (h < 12 || h > 14)) return `${n} порції`;
  return `${n} порцій`;
}

/** «25 хв», «1 год», «1 год 30 хв». */
export function minutesText(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} хв`;
  return m ? `${h} год ${m} хв` : `${h} год`;
}
