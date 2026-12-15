import type { Place, ProductKind } from "@/generated/prisma/client";

// Звичайні продукти, щоб новий продукт одразу мав тип (термін), полицю й картинку.
// Картинка — назва файлу з public/pictures без розширення. Немає своєї — кошик на --fill.

export interface CatalogEntry {
  name: string;
  kind: ProductKind;
  place: Place;
  picture?: string;
  /** Інші назви того самого: однина, розмовне, неправильний родовий («яєць»), який не вгадати закінченням. */
  also?: string[];
  /** Є в кожній кухні: рецепт без нього все одно «Усе є» (4.5). */
  staple?: boolean;
}

const F = "FRIDGE" as const;
const S = "SHELF" as const;
const Z = "FREEZER" as const;

export const CATALOG: CatalogEntry[] = [
  // Молочне
  { name: "Молоко", kind: "DAIRY", place: F, picture: "milk" },
  { name: "Масло", kind: "DAIRY", place: F, picture: "butter", also: ["Масло вершкове"] },
  { name: "Кефір", kind: "DAIRY", place: F, picture: "milk" },
  { name: "Ряжанка", kind: "DAIRY", place: F, picture: "milk" },
  { name: "Йогурт", kind: "DAIRY", place: F, picture: "jar" },
  { name: "Сметана", kind: "DAIRY", place: F, picture: "jar" },
  { name: "Вершки", kind: "DAIRY", place: F, picture: "milk" },
  { name: "Сир кисломолочний", kind: "DAIRY", place: F, also: ["Творог", "Кисломолочний сир"] },
  { name: "Сирки", kind: "DAIRY", place: F, also: ["Сирок", "Глазуровані сирки"] },
  { name: "Моцарела", kind: "DAIRY", place: F, picture: "cheese" },
  { name: "Бринза", kind: "DAIRY", place: F, picture: "cheese" },
  { name: "Сир", kind: "HARD_CHEESE", place: F, picture: "cheese", also: ["Сир твердий", "Твердий сир"] },
  { name: "Пармезан", kind: "HARD_CHEESE", place: F, picture: "cheese" },
  { name: "Сир плавлений", kind: "DAIRY", place: F, picture: "cheese" },
  { name: "Яйця", kind: "EGGS", place: F, picture: "egg", also: ["Яйце", "Яєць"] },

  // Мʼясо й риба
  { name: "Курка", kind: "MEAT", place: F, picture: "chicken", also: ["Курятина"] },
  { name: "Куряче філе", kind: "MEAT", place: F, picture: "chicken", also: ["Філе куряче"] },
  { name: "Курячі стегна", kind: "MEAT", place: F, picture: "chicken", also: ["Стегна"] },
  { name: "Курячі крильця", kind: "MEAT", place: F, picture: "chicken", also: ["Крильця"] },
  { name: "Індичка", kind: "MEAT", place: F, picture: "chicken" },
  { name: "Мʼясо", kind: "MEAT", place: F, picture: "meat" },
  { name: "Свинина", kind: "MEAT", place: F, picture: "meat" },
  { name: "Яловичина", kind: "MEAT", place: F, picture: "meat" },
  { name: "Фарш", kind: "MEAT", place: F, picture: "meat" },
  { name: "Печінка", kind: "MEAT", place: F, picture: "meat" },
  { name: "Сало", kind: "MEAT", place: F, picture: "meat" },
  { name: "Ковбаса", kind: "MEAT", place: F, picture: "meat" },
  { name: "Сосиски", kind: "MEAT", place: F, picture: "meat" },
  { name: "Шинка", kind: "MEAT", place: F, picture: "meat" },
  { name: "Бекон", kind: "MEAT", place: F, picture: "meat" },
  { name: "Риба", kind: "FISH", place: F, picture: "fish" },
  { name: "Лосось", kind: "FISH", place: F, picture: "fish", also: ["Сьомга"] },
  { name: "Скумбрія", kind: "FISH", place: F, picture: "fish" },
  { name: "Оселедець", kind: "FISH", place: F, picture: "fish" },
  { name: "Хек", kind: "FISH", place: F, picture: "fish" },
  { name: "Креветки", kind: "FISH", place: Z, picture: "fish" },
  { name: "Тунець консервований", kind: "STABLE", place: S, picture: "fish", also: ["Тунець"] },

  // Хліб і випічка
  { name: "Хліб", kind: "BREAD", place: S, picture: "bread", also: ["Хлібина"] },
  { name: "Батон", kind: "BREAD", place: S, picture: "bread" },
  { name: "Лаваш", kind: "BREAD", place: S, picture: "bread" },
  { name: "Булочки", kind: "BREAD", place: S, picture: "bread", also: ["Булочка", "Булки"] },
  { name: "Тортилья", kind: "BREAD", place: S, picture: "bread" },
  { name: "Печиво", kind: "STABLE", place: S },
  { name: "Круасани", kind: "BREAD", place: S, picture: "bread", also: ["Круасан"] },

  // Овочі, фрукти, зелень
  { name: "Картопля", kind: "PRODUCE", place: S, picture: "potato" },
  { name: "Цибуля", kind: "PRODUCE", place: S, picture: "onion" },
  { name: "Цибуля зелена", kind: "PRODUCE", place: F, picture: "onion" },
  { name: "Часник", kind: "PRODUCE", place: S, picture: "garlic" },
  { name: "Морква", kind: "PRODUCE", place: F, picture: "carrot" },
  { name: "Буряк", kind: "PRODUCE", place: F },
  { name: "Капуста", kind: "PRODUCE", place: F, picture: "cabbage" },
  { name: "Капуста пекінська", kind: "PRODUCE", place: F, picture: "cabbage" },
  { name: "Броколі", kind: "PRODUCE", place: F, picture: "cabbage" },
  { name: "Цвітна капуста", kind: "PRODUCE", place: F, picture: "cabbage" },
  { name: "Помідори", kind: "PRODUCE", place: F, picture: "tomato", also: ["Помідор", "Томати"] },
  { name: "Огірки", kind: "PRODUCE", place: F, picture: "cucumber", also: ["Огірок"] },
  { name: "Перець", kind: "PRODUCE", place: F, also: ["Перець болгарський", "Болгарський перець"] },
  { name: "Кабачок", kind: "PRODUCE", place: F, also: ["Кабачки"] },
  { name: "Баклажан", kind: "PRODUCE", place: F, also: ["Баклажани"] },
  { name: "Гарбуз", kind: "PRODUCE", place: S },
  { name: "Гриби", kind: "PRODUCE", place: F, picture: "mushroom", also: ["Печериці"] },
  { name: "Салат", kind: "PRODUCE", place: F, also: ["Листя салату"] },
  { name: "Шпинат", kind: "PRODUCE", place: F },
  { name: "Кріп", kind: "PRODUCE", place: F },
  { name: "Петрушка", kind: "PRODUCE", place: F },
  { name: "Зелень", kind: "PRODUCE", place: F },
  { name: "Редиска", kind: "PRODUCE", place: F },
  { name: "Кукурудза", kind: "PRODUCE", place: F },
  { name: "Авокадо", kind: "PRODUCE", place: S },
  { name: "Лимон", kind: "PRODUCE", place: F, picture: "lemon", also: ["Лимони"] },
  { name: "Лайм", kind: "PRODUCE", place: F, picture: "lemon" },
  { name: "Яблука", kind: "PRODUCE", place: F, also: ["Яблуко"] },
  { name: "Банани", kind: "PRODUCE", place: S, also: ["Банан"] },
  { name: "Апельсини", kind: "PRODUCE", place: S, also: ["Апельсин"] },
  { name: "Мандарини", kind: "PRODUCE", place: S, also: ["Мандарин"] },
  { name: "Груші", kind: "PRODUCE", place: F, also: ["Груша"] },
  { name: "Виноград", kind: "PRODUCE", place: F },
  { name: "Ягоди", kind: "PRODUCE", place: F },
  { name: "Ківі", kind: "PRODUCE", place: F },

  // Готове
  { name: "Вареники", kind: "STABLE", place: Z, also: ["Вареники заморожені"] },
  { name: "Пельмені", kind: "STABLE", place: Z },
  { name: "Млинці заморожені", kind: "STABLE", place: Z },
  { name: "Овочі заморожені", kind: "STABLE", place: Z, also: ["Овочева суміш"] },
  { name: "Піца", kind: "COOKED", place: F },
  { name: "Салат готовий", kind: "COOKED", place: F },
  { name: "Хумус", kind: "COOKED", place: F, picture: "jar" },
  { name: "Морозиво", kind: "STABLE", place: Z, picture: "icecream" },

  // Бакалія
  { name: "Борошно", kind: "STABLE", place: S, picture: "flour" },
  { name: "Цукор", kind: "STABLE", place: S, picture: "flour", also: ["Цукру"] },
  { name: "Сіль", kind: "STABLE", place: S, picture: "salt", staple: true, also: ["Солі"] },
  { name: "Рис", kind: "STABLE", place: S, picture: "rice" },
  { name: "Гречка", kind: "STABLE", place: S, picture: "rice" },
  { name: "Вівсянка", kind: "STABLE", place: S, picture: "rice", also: ["Вівсяні пластівці"] },
  { name: "Пшоно", kind: "STABLE", place: S, picture: "rice" },
  { name: "Булгур", kind: "STABLE", place: S, picture: "rice" },
  { name: "Кускус", kind: "STABLE", place: S, picture: "rice" },
  { name: "Манка", kind: "STABLE", place: S, picture: "flour" },
  { name: "Макарони", kind: "STABLE", place: S, picture: "pasta", also: ["Паста", "Спагеті"] },
  { name: "Локшина", kind: "STABLE", place: S, picture: "pasta" },
  { name: "Квасоля", kind: "STABLE", place: S, picture: "beans" },
  { name: "Сочевиця", kind: "STABLE", place: S, picture: "beans" },
  { name: "Горох", kind: "STABLE", place: S, picture: "beans" },
  { name: "Нут", kind: "STABLE", place: S, picture: "beans" },
  { name: "Горошок консервований", kind: "STABLE", place: S, picture: "beans", also: ["Горошок"] },
  { name: "Кукурудза консервована", kind: "STABLE", place: S },
  { name: "Олія", kind: "STABLE", place: S, picture: "amphora", also: ["Олія соняшникова"], staple: true },
  { name: "Оливкова олія", kind: "STABLE", place: S, picture: "amphora", staple: true },
  { name: "Оцет", kind: "STABLE", place: S, picture: "amphora" },
  { name: "Мед", kind: "STABLE", place: S, picture: "honey" },
  { name: "Варення", kind: "STABLE", place: S, picture: "jar" },
  { name: "Майонез", kind: "STABLE", place: F, picture: "jar" },
  { name: "Кетчуп", kind: "STABLE", place: F, picture: "jar" },
  { name: "Гірчиця", kind: "STABLE", place: F, picture: "jar" },
  { name: "Томатна паста", kind: "STABLE", place: S, picture: "jar" },
  { name: "Соєвий соус", kind: "STABLE", place: S, picture: "amphora" },
  { name: "Спеції", kind: "STABLE", place: S, picture: "salt", also: ["Приправа"], staple: true },
  { name: "Перець чорний", kind: "STABLE", place: S, picture: "salt", staple: true },
  { name: "Сода", kind: "STABLE", place: S, picture: "salt" },
  { name: "Дріжджі", kind: "STABLE", place: S },
  { name: "Розпушувач", kind: "STABLE", place: S },
  { name: "Какао", kind: "STABLE", place: S },
  { name: "Кава", kind: "STABLE", place: S, picture: "mug" },
  { name: "Чай", kind: "STABLE", place: S, picture: "mug" },
  { name: "Шоколад", kind: "STABLE", place: S },
  { name: "Цукерки", kind: "STABLE", place: S },
  { name: "Горіхи", kind: "STABLE", place: S },
  { name: "Сухофрукти", kind: "STABLE", place: S },
  { name: "Чипси", kind: "STABLE", place: S, picture: "chips" },
  { name: "Сухарики", kind: "STABLE", place: S, picture: "chips" },
  { name: "Пластівці", kind: "STABLE", place: S, picture: "rice", also: ["Сухий сніданок"] },
  { name: "Консерви", kind: "STABLE", place: S, picture: "jar" },
  { name: "Огірки мариновані", kind: "STABLE", place: S, picture: "jar", also: ["Консервовані огірки"] },

  // Напої
  { name: "Вода", kind: "STABLE", place: S, staple: true },
  { name: "Сік", kind: "STABLE", place: S },
  { name: "Мінеральна вода", kind: "STABLE", place: S, also: ["Мінералка"] },
  { name: "Пиво", kind: "STABLE", place: F },
  { name: "Вино", kind: "STABLE", place: S, picture: "amphora" },

  // Не їжа
  { name: "Порошок", kind: "NOT_FOOD", place: S, picture: "soap", also: ["Пральний порошок"] },
  { name: "Мило", kind: "NOT_FOOD", place: S, picture: "soap" },
  { name: "Шампунь", kind: "NOT_FOOD", place: S, picture: "soap" },
  { name: "Гель для душу", kind: "NOT_FOOD", place: S, picture: "soap" },
  { name: "Зубна паста", kind: "NOT_FOOD", place: S, picture: "soap" },
  { name: "Засіб для посуду", kind: "NOT_FOOD", place: S, picture: "soap", also: ["Фейрі"] },
  { name: "Губки", kind: "NOT_FOOD", place: S, picture: "soap" },
  { name: "Туалетний папір", kind: "NOT_FOOD", place: S, also: ["Туалетка"] },
  { name: "Паперові рушники", kind: "NOT_FOOD", place: S },
  { name: "Серветки", kind: "NOT_FOOD", place: S },
  { name: "Пакети для сміття", kind: "NOT_FOOD", place: S, picture: "bag" },
  { name: "Фольга", kind: "NOT_FOOD", place: S },
  { name: "Пергамент", kind: "NOT_FOOD", place: S },
  { name: "Батарейки", kind: "NOT_FOOD", place: S, picture: "tools" },
  { name: "Лампочка", kind: "NOT_FOOD", place: S, picture: "tools" },
  { name: "Підгузки", kind: "NOT_FOOD", place: S },
  { name: "Корм для кота", kind: "NOT_FOOD", place: S },
  { name: "Корм для собаки", kind: "NOT_FOOD", place: S },
];

/** Нижній регістр, один пробіл, один апостроф: «Мʼясо», «М'ясо» і «мʼясо » — той самий продукт. */
export function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, " ").replace(/['’`ʹ]/g, "ʼ").toLocaleLowerCase("uk");
}

const BY_NAME = new Map<string, CatalogEntry>();
for (const entry of CATALOG) {
  for (const name of [entry.name, ...(entry.also ?? [])]) BY_NAME.set(normalizeName(name), entry);
}

export function findInCatalog(name: string): CatalogEntry | undefined {
  return BY_NAME.get(normalizeName(name));
}
