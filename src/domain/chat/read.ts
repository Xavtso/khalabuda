import { AMOUNT_MAX, DETAILS_MAX, NAME_MAX, type Unit } from "../products/amount";
import { findInCatalog } from "../products/catalog";
import { eventFromSentence, parseSentence, type SentenceEvent } from "../sentence";

// Що прислали боту (етап 10): правила без AI, у такому порядку.
// «купи…» — покупки; є день і година — подія; починається з дієслова — справа собі; інакше питаємо.

export interface ShoppingLine {
  name: string;
  amount: number | null;
  unit: Unit | null;
  details: string | null;
}

export type Reading =
  | { kind: "shopping"; items: ShoppingLine[] }
  | { kind: "event"; event: SentenceEvent }
  | { kind: "task"; title: string; date: string | null }
  | { kind: "unknown" };

export type ChatKind = "shopping" | "task" | "event";

const BUY = /^(?:купи|купіть|купити)(?=$|[\s,:])[\s,:]*/iu;
// «, будь ласка» у будь-якому місці й «плз» не є покупкою.
const PLEASE = /,?\s*(?:будь\s+ласка|будьласка|плз|пліз)[.!]?/giu;
// Інфінітив: «полагодити», «записатись», «помитися». Наказовий спосіб схожий на іменники («ключі»), тож його не вгадуємо.
const VERB = /^(?:не\s+)?[\p{L}ʼ']+(?:ти|тись|тися)(?=$|[\s,.!?:;])/iu;

const UNIT_WORDS: Record<string, Unit> = {
  шт: "шт", штук: "шт", штуки: "шт", кг: "кг", л: "л",
  пачка: "пачка", пачки: "пачка", пачок: "пачка", пачку: "пачка",
  банка: "банка", банки: "банка", банок: "банка", банку: "банка",
};
const SIZE_WORDS = "г|гр|мл|кг|л|шт|штук|штуки|пачк[аиу]|пачок|банк[аиу]|банок";

const capital = (text: string) => text.charAt(0).toLocaleUpperCase("uk") + text.slice(1);

/**
 * Після «купи» назва стоїть у родовому чи множині: «молока», «2 батони», «картоплі».
 * Пробуємо звичні закінчення й беремо форму, яку знає довідник. Не знає — лишаємо як написали.
 */
export function shoppingName(raw: string): string {
  const name = raw.trim().replace(/\s+/g, " ");
  const known = findInCatalog(name);
  if (known) return known.name;
  if (!name.includes(" ")) {
    const endings: [RegExp, string][] = [
      [/а$/u, "о"], [/а$/u, ""], [/у$/u, ""], [/ю$/u, "ь"], [/и$/u, "а"], [/і$/u, "я"], [/ів$/u, "и"],
      [/и$/u, ""], [/і$/u, ""], [/ок$/u, "ки"], [/$/u, "а"], [/ь$/u, "і"],
    ];
    for (const [ending, replacement] of endings) {
      if (!ending.test(name)) continue;
      const entry = findInCatalog(name.replace(ending, replacement));
      if (entry) return entry.name;
    }
  }
  return capital(name);
}

/** «2 батони», «сир 300 г», «1 кг яблук», «молоко»: назва, кількість і решта в деталях. */
function shoppingLine(part: string): ShoppingLine | null {
  let rest = part.trim().replace(/[.!]+$/u, "");
  if (!rest) return null;
  // Значення ставить take() нижче; без «as» TypeScript вважав би їх назавжди null.
  let amount = null as number | null;
  let unit = null as Unit | null;
  let details = null as string | null;

  const take = (count: string, word: string | undefined) => {
    const n = Number(count.replace(",", "."));
    const u = word ? UNIT_WORDS[word.toLocaleLowerCase("uk")] : "шт";
    if (u && Number.isInteger(n) && n >= 1 && n <= AMOUNT_MAX) {
      amount = n;
      unit = u;
    } else {
      details = `${count} ${word ?? ""}`.trim();
    }
  };
  const before = rest.match(new RegExp(`^(\\d+(?:[.,]\\d+)?)\\s*(${SIZE_WORDS})?\\.?\\s+(.+)$`, "iu"));
  const after = rest.match(new RegExp(`^(.+?)\\s+(\\d+(?:[.,]\\d+)?)\\s*(${SIZE_WORDS})?\\.?$`, "iu"));
  if (before) {
    take(before[1], before[2]);
    rest = before[3];
  } else if (after) {
    take(after[2], after[3]);
    rest = after[1];
  }
  const name = shoppingName(rest);
  if (!name || name.length > NAME_MAX || (details?.length ?? 0) > DETAILS_MAX) return null;
  return { name, amount, unit, details };
}

function shoppingLines(list: string): ShoppingLine[] {
  return list
    .replace(PLEASE, "")
    .split(/\s*[,;\n]\s*|\s+(?:і|й|та)\s+/u)
    .flatMap((part) => shoppingLine(part) ?? []);
}

/** Розбирає повідомлення за правилами плану. now і zone потрібні для «завтра» й «у четвер». */
export function readMessage(text: string, now: Date, zone: string): Reading {
  const clean = text.trim();
  const buy = clean.match(BUY);
  if (buy) {
    const items = shoppingLines(clean.slice(buy[0].length));
    if (items.length) return { kind: "shopping", items };
  }
  const parts = parseSentence(clean, now, zone);
  if (parts.date && parts.start && parts.title) return { kind: "event", event: eventFromSentence(clean, now, zone) };
  if (VERB.test(clean) && parts.title) return { kind: "task", title: parts.title, date: parts.date };
  return { kind: "unknown" };
}

/** Людина сама сказала, куди покласти («Куди це покласти?»). */
export function readAs(kind: ChatKind, text: string, now: Date, zone: string): Reading {
  const clean = text.trim();
  if (kind === "shopping") {
    const items = shoppingLines(clean.replace(BUY, ""));
    return items.length ? { kind, items } : { kind: "unknown" };
  }
  if (kind === "event") return { kind, event: eventFromSentence(clean, now, zone) };
  const parts = parseSentence(clean, now, zone);
  return { kind, title: parts.title || capital(clean), date: parts.date };
}
