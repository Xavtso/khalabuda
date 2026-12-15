import type { Place, ProductKind, StockLevel } from "@/generated/prisma/client";
import type { Db } from "@/server/db";
import { invalid, notFound } from "./errors";
import { isUuid, type Member } from "./members";
import { DETAILS_MAX, NAME_MAX } from "./products/amount";
import { addProducts, pictureUrl, productFor, type Tx } from "./shopping";
import { dateFromDb, dateToDb, daysBetween, localDate, shiftDate } from "./time";

// ---------- Терміни (4.4) ----------

/** Стартові дні за типом. Мʼясо, риба, готове та яйця звірені з FoodSafety.gov, решта — оцінка. */
export const SHELF_DAYS = {
  MEAT: 2,
  FISH: 2,
  COOKED: 3,
  BREAD: 4,
  DAIRY: 5,
  PRODUCE: 5,
  HARD_CHEESE: 21,
  EGGS: 21,
} as const satisfies Partial<Record<ProductKind, number>>;

export type TrackedKind = keyof typeof SHELF_DAYS;
export const TRACKED_KINDS = Object.keys(SHELF_DAYS) as TrackedKind[];
export const isTracked = (kind: ProductKind): kind is TrackedKind => kind in SHELF_DAYS;

// Довше восьми тижнів продукт у холодильнику не живе, а степер іде тижнями після двох.
export const EAT_DAYS_MAX = 56;
// «Зʼїсти першим»: те, чому лишилось до трьох днів.
export const SOON_DAYS = 3;

/**
 * Скільки днів лишилось до кінця терміну, або null, якщо не стежимо:
 * морозилка, крупи й невідоме, свій термін 0.
 */
export function daysLeft(
  item: { place: Place; acquiredAt: string; eatDays: number | null },
  kindDays: number | null,
  today: string,
): number | null {
  if (item.place === "FREEZER") return null;
  const days = item.eatDays ?? kindDays;
  if (!days) return null;
  return daysBetween(today, shiftDate(item.acquiredAt, days));
}

/** Підпис у «Зʼїсти першим». Слів «безпечно» і «можна їсти» не пишемо: терміни — оцінка, а не гарантія. */
export function eatLabel(left: number): string | null {
  if (left > SOON_DAYS) return null;
  if (left >= 2) return `ще ${left} дні`;
  if (left === 1) return "краще до завтра";
  if (left === 0) return "краще сьогодні";
  return "перевір, чи ще добре";
}

/** Дні за типом у цій халабуді: свої налаштування поверх стартових. */
export async function kindDays(db: Db | Tx, spaceId: string): Promise<Record<TrackedKind, number>> {
  const own = await db.shelfLife.findMany({ where: { spaceId } });
  const days: Record<TrackedKind, number> = { ...SHELF_DAYS };
  for (const row of own) if (isTracked(row.kind)) days[row.kind] = row.days;
  return days;
}

export async function shelfLife(db: Db, _now: Date, actor: Member) {
  const days = await kindDays(db, actor.spaceId);
  return { kinds: TRACKED_KINDS.map((kind) => ({ kind, days: days[kind] })) };
}

/** «Терміни продуктів»: свій термін типу. Повернули стартовий — свій рядок прибираємо. */
export async function setShelfLife(db: Db, _now: Date, actor: Member, kind: ProductKind, days: number) {
  if (!isTracked(kind) || !Number.isInteger(days) || days < 1 || days > EAT_DAYS_MAX) throw invalid();
  const key = { spaceId_kind: { spaceId: actor.spaceId, kind } };
  if (days === SHELF_DAYS[kind]) await db.shelfLife.deleteMany({ where: { spaceId: actor.spaceId, kind } });
  else await db.shelfLife.upsert({ where: key, create: { spaceId: actor.spaceId, kind, days }, update: { days } });
}

// ---------- Запаси ----------

const PLACES: Place[] = ["FRIDGE", "SHELF", "FREEZER"];

export interface PantryProduct {
  productId: string;
  name: string;
  picture: string | null;
  level: StockLevel;
}

/**
 * Екран «Запаси»: «Зʼїсти першим», «Закінчується» і полиці.
 * Те, що закінчилось, з полиць зникає: воно вже в покупках.
 */
export async function pantryView(db: Db, now: Date, actor: Member) {
  const today = localDate(now, actor.space.timezone);
  const [all, days] = await Promise.all([
    db.pantryItem.findMany({ where: { spaceId: actor.spaceId }, include: { product: true } }),
    kindDays(db, actor.spaceId),
  ]);
  const rows = all.filter((row) => row.level !== "OUT");
  rows.sort((a, b) => a.product.name.localeCompare(b.product.name, "uk"));

  const soon = rows
    .flatMap((row) => {
      const left = daysLeft(
        { place: row.place, acquiredAt: dateFromDb(row.acquiredAt), eatDays: row.eatDays },
        isTracked(row.product.kind) ? days[row.product.kind] : null,
        today,
      );
      const label = left === null ? null : eatLabel(left);
      return left === null || !label ? [] : [{ left, productId: row.productId, name: row.product.name, picture: pictureUrl(row.product.picture, now), label }];
    })
    .sort((a, b) => a.left - b.left)
    .map(({ left, ...item }) => ({ ...item, urgent: left <= 0 }));

  const low = rows.filter((row) => row.level === "LOW");
  const listed = await db.shoppingItem.findMany({
    where: { spaceId: actor.spaceId, boughtAt: null, productId: { in: low.map((row) => row.productId) } },
    select: { productId: true },
  });

  const view = (row: (typeof rows)[number]): PantryProduct => ({
    productId: row.productId,
    name: row.product.name,
    picture: pictureUrl(row.product.picture, now),
    level: row.level,
  });

  return {
    soon,
    low: low.map(view),
    // «У списку»: усе, що закінчується, уже чекає в покупках.
    lowListed: low.length > 0 && listed.length === new Set(low.map((row) => row.productId)).size,
    shelves: PLACES.map((place) => ({ place, items: rows.filter((row) => row.place === place).map(view) })).filter((s) => s.items.length > 0),
    // Для форми «Покласти вдома»: свій термін продукту і дні типів, щоб показати, що буде.
    eatDays: all.filter((row) => row.eatDays !== null).map((row) => ({ name: row.product.name, days: row.eatDays! })),
    kindDays: days,
  };
}

/**
 * Для вечірнього зведення: продукти, чий останній добрий день — завтра.
 * Прострочене тут не повторюємо щовечора: його видно в «Зʼїсти першим».
 */
export async function eatTomorrow(db: Db, spaceId: string, tomorrow: string): Promise<string[]> {
  const [rows, days] = await Promise.all([
    db.pantryItem.findMany({ where: { spaceId, level: { not: "OUT" } }, include: { product: true } }),
    kindDays(db, spaceId),
  ]);
  return rows
    .filter(
      (row) =>
        daysLeft(
          { place: row.place, acquiredAt: dateFromDb(row.acquiredAt), eatDays: row.eatDays },
          isTracked(row.product.kind) ? days[row.product.kind] : null,
          tomorrow,
        ) === 0,
    )
    .map((row) => row.product.name)
    .sort((a, b) => a.localeCompare(b, "uk"));
}

async function ownPantry(tx: Tx, actor: Member, productIds: string[]) {
  if (productIds.length === 0 || productIds.some((id) => !isUuid(id))) throw invalid();
  const rows = await tx.pantryItem.findMany({ where: { spaceId: actor.spaceId, productId: { in: productIds } } });
  if (rows.length !== new Set(productIds).size) throw notFound();
  return rows;
}

export interface LevelsResult {
  before: { productId: string; level: StockLevel }[];
  /** Нові рядки покупок, щоб «Повернути» їх прибрало. */
  added: string[];
  names: string[];
}

/**
 * «Є», «Мало», «Закінчилось» для кількох продуктів одразу.
 * «Закінчилось» у тій самій транзакції кладе продукт у покупки (4.3); що вже чекає там, вдруге не додаємо.
 */
export async function setLevels(db: Db, _now: Date, actor: Member, productIds: string[], level: StockLevel): Promise<LevelsResult> {
  return db.$transaction(async (tx) => {
    const rows = await ownPantry(tx, actor, productIds);
    await tx.pantryItem.updateMany({ where: { spaceId: actor.spaceId, productId: { in: productIds } }, data: { level } });
    const added = level === "OUT" ? await addProducts(tx, actor, rows.map((row) => ({ productId: row.productId }))) : [];
    const products = await tx.product.findMany({ where: { id: { in: productIds } }, orderBy: { name: "asc" } });
    return {
      before: rows.map((row) => ({ productId: row.productId, level: row.level })),
      added: added.map((item) => item.id),
      names: products.map((p) => p.name),
    };
  });
}

/**
 * «Повернути» після «Закінчилось»: рівні як були, а покупки, які додала саме ця дія, прибираємо.
 * Куплене вже не чіпаємо: воно поїхало в запаси.
 */
export async function undoLevels(db: Db, _now: Date, actor: Member, undo: Omit<LevelsResult, "names">) {
  if (undo.added.some((id) => !isUuid(id))) throw invalid();
  await db.$transaction(async (tx) => {
    await ownPantry(tx, actor, undo.before.map((b) => b.productId));
    for (const { productId, level } of undo.before) {
      await tx.pantryItem.update({ where: { productId }, data: { level } });
    }
    await tx.shoppingItem.deleteMany({ where: { id: { in: undo.added }, spaceId: actor.spaceId, addedById: actor.id, boughtAt: null } });
  });
}

/** «У покупки» на картці «Закінчується»: усе «Мало», чого ще немає в списку. */
export async function buyLow(db: Db, _now: Date, actor: Member) {
  return db.$transaction(async (tx) => {
    const low = await tx.pantryItem.findMany({ where: { spaceId: actor.spaceId, level: "LOW" }, select: { productId: true } });
    const added = await addProducts(tx, actor, low);
    return { added: added.length };
  });
}

/**
 * Закінчилось після «Приготували»: продукт стає «Закінчилось» і йде в покупки.
 * Продукт, якого в запасах не було, просто йде в покупки.
 */
export async function markOut(tx: Tx, actor: Member, productIds: string[]) {
  await tx.pantryItem.updateMany({ where: { spaceId: actor.spaceId, productId: { in: productIds } }, data: { level: "OUT" } });
  return addProducts(tx, actor, productIds.map((productId) => ({ productId })));
}

export interface PutInput {
  name: string;
  place: Place;
  level: "HAVE" | "LOW";
  /** Свій термін; null — не чіпали: лишається, як був. 0 — не стежимо. */
  eatDays: number | null;
  note: string | null;
  photo?: string | null;
}

/**
 * «Покласти вдома» (NewProduct). Продукт зʼявився сьогодні: відлік терміну починається заново.
 * Так само «дістали з морозилки»: кладемо в холодильник, і рахуємо від цього дня (4.4).
 */
export async function putProduct(db: Db, now: Date, actor: Member, input: PutInput) {
  const name = input.name.trim().replace(/\s+/g, " ");
  const note = input.note?.trim() || null;
  if (!name || name.length > NAME_MAX || (note?.length ?? 0) > DETAILS_MAX) throw invalid();
  if (input.eatDays !== null && (!Number.isInteger(input.eatDays) || input.eatDays < 0 || input.eatDays > EAT_DAYS_MAX)) throw invalid();
  if (input.photo && !/^[0-9a-f-]{36}\.webp$/.test(input.photo)) throw invalid();
  const today = dateToDb(localDate(now, actor.space.timezone));

  return db.$transaction(async (tx) => {
    const product = await productFor(tx, actor.spaceId, name);
    // Порошок і пакети живуть у покупках, а не в запасах (4.3).
    if (product.kind === "NOT_FOOD") throw invalid();
    if (input.photo) await tx.product.update({ where: { id: product.id }, data: { picture: input.photo } });
    const data = { level: input.level, place: input.place, acquiredAt: today, note };
    await tx.pantryItem.upsert({
      where: { productId: product.id },
      create: { productId: product.id, spaceId: actor.spaceId, ...data, eatDays: input.eatDays },
      update: input.eatDays === null ? data : { ...data, eatDays: input.eatDays },
    });
    return { productId: product.id, name: product.name };
  });
}
