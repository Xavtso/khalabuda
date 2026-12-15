import { Prisma, type ItemPriority, type Place, type Plaid, type Product, type ProductKind, type ShoppingItem, type StockLevel } from "@/generated/prisma/client";
import type { Db } from "@/server/db";
import { signedFileUrl } from "@/server/files";
import { conflict, invalid, isUniqueViolation, notFound } from "./errors";
import { isUuid, type Member } from "./members";
import { AMOUNT_MAX, BRAND_MAX, DETAILS_MAX, NAME_MAX, isUnit } from "./products/amount";
import { CATALOG, findInCatalog, normalizeName } from "./products/catalog";
import { DAY_MS, dateFromDb, dateToDb, localDate, zonedInstant } from "./time";

export type Tx = Prisma.TransactionClient;

// «Часто берете»: що купили щонайменше двічі за 90 днів. Один раз — ще не звичка.
const USUAL_DAYS = 90;
const USUAL_MIN = 2;
const USUAL_COUNT = 4;

// Своє фото продукту лежить у FILES_DIR як <uuid>.webp; решта картинок — ключі з public/pictures.
const UPLOADED = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/;

export interface ItemInput {
  name: string;
  amount: number | null;
  unit: string | null;
  details: string | null;
  brand: string | null;
  priority: ItemPriority;
  /** Своє фото продукту з /photos. Порожнє — фото не міняємо. */
  photo?: string | null;
}

/** Що було в запасах до покупки. absent — продукту там не було, «Повернути» його прибере. */
export type PantryBefore = { absent: true } | { level: StockLevel; place: Place; acquiredAt: string; eatDays: number | null; note: string | null };

export interface Person {
  id: string;
  name: string;
  plaid: Plaid | null;
}

export interface ItemView {
  id: string;
  name: string;
  amount: number | null;
  unit: string | null;
  details: string | null;
  brand: string | null;
  priority: ItemPriority;
  picture: string | null;
  addedBy: Person;
  boughtBy: Person | null;
}

export interface ProductHint {
  name: string;
  picture: string | null;
  kind: ProductKind;
  place: Place;
}

// ---------- Довідник ----------

/** Картинка для img: своє фото підписаним посиланням, з довідника — статичний файл. */
export function pictureUrl(picture: string | null, now: Date): string | null {
  if (!picture) return null;
  if (UPLOADED.test(picture)) return signedFileUrl(picture, now);
  return `/pictures/${picture}.webp`;
}

// Де зазвичай лежить продукт, коли довідник про нього не знає.
export function defaultPlace(kind: ProductKind): Place {
  return kind === "BREAD" || kind === "STABLE" || kind === "OTHER" || kind === "NOT_FOOD" ? "SHELF" : "FRIDGE";
}

/**
 * Продукт халабуди за назвою: свій, за синонімом, із довідника або новий `OTHER`.
 * «Яйце» й «яйця» — той самий продукт, тож у списку його не буде двічі.
 */
export async function productFor(tx: Tx, spaceId: string, name: string): Promise<Product> {
  const key = normalizeName(name);
  const own = await tx.product.findUnique({ where: { spaceId_normalizedName: { spaceId, normalizedName: key } } });
  if (own) return own;
  const alias = await tx.productAlias.findUnique({ where: { spaceId_normalizedRaw: { spaceId, normalizedRaw: key } }, include: { product: true } });
  if (alias) return alias.product;

  const entry = findInCatalog(name);
  const canonical = entry?.name ?? name.trim().replace(/\s+/g, " ");
  const canonicalKey = normalizeName(canonical);
  if (canonicalKey !== key) {
    const known = await tx.product.findUnique({ where: { spaceId_normalizedName: { spaceId, normalizedName: canonicalKey } } });
    if (known) return known;
  }
  return tx.product.create({
    data: {
      spaceId,
      name: canonical,
      normalizedName: canonicalKey,
      kind: entry?.kind ?? "OTHER",
      place: entry?.place ?? null,
      picture: entry?.picture ?? null,
      isStaple: entry?.staple ?? false,
    },
  });
}

/**
 * Кладе продукти в покупки одним запитом, крім тих, що вже чекають у списку (4.3).
 * Це тримає унікальний індекс «один активний рядок на продукт»: наявний рядок, як і подвійне натискання,
 * просто нічого не додає. Повертає нові рядки.
 */
export async function addProducts(
  tx: Tx,
  actor: Member,
  rows: { productId: string; details?: string | null; recipeId?: string | null }[],
): Promise<ShoppingItem[]> {
  const unique = [...new Map(rows.map((r) => [r.productId, r])).values()];
  if (unique.length === 0) return [];
  return tx.shoppingItem.createManyAndReturn({
    data: unique.map((r) => ({
      spaceId: actor.spaceId,
      productId: r.productId,
      addedById: actor.id,
      details: r.details ?? null,
      recipeId: r.recipeId ?? null,
    })),
    skipDuplicates: true,
  });
}

/** Підказки для назви: продукти халабуди, потім довідник. Свої перші: їх уже купували. */
export async function productHints(db: Db, now: Date, actor: Member): Promise<ProductHint[]> {
  const own = await db.product.findMany({ where: { spaceId: actor.spaceId }, orderBy: { name: "asc" } });
  const seen = new Set(own.map((p) => p.normalizedName));
  return [
    ...own.map((p) => ({ name: p.name, picture: pictureUrl(p.picture, now), kind: p.kind, place: p.place ?? defaultPlace(p.kind) })),
    ...CATALOG.filter((e) => !seen.has(normalizeName(e.name))).map((e) => ({
      name: e.name,
      picture: pictureUrl(e.picture ?? null, now),
      kind: e.kind,
      place: e.place,
    })),
  ];
}

// ---------- Список ----------

function clean(input: ItemInput) {
  const name = input.name.trim().replace(/\s+/g, " ");
  const details = input.details?.trim() || null;
  const brand = input.brand?.trim() || null;
  if (!name || name.length > NAME_MAX) throw invalid();
  if ((details?.length ?? 0) > DETAILS_MAX || (brand?.length ?? 0) > BRAND_MAX) throw invalid();
  if (input.amount !== null && (!Number.isInteger(input.amount) || input.amount < 1 || input.amount > AMOUNT_MAX)) throw invalid();
  if (input.unit !== null && !isUnit(input.unit)) throw invalid();
  if (input.photo && !UPLOADED.test(input.photo)) throw invalid();
  return { name, details, brand, amount: input.amount, unit: input.unit, priority: input.priority, photo: input.photo };
}

/**
 * Додати покупку. Продукт, який уже чекає в списку, вдруге не додаємо: віддаємо наявний (`existed`),
 * і екран відкриває його. Повтор того самого запиту з тим самим id нічого не створює.
 */
export async function addItem(db: Db, now: Date, actor: Member, input: ItemInput & { id: string }) {
  if (!isUuid(input.id)) throw invalid();
  const data = clean(input);

  const attempt = async () => {
    const again = await db.shoppingItem.findUnique({ where: { id: input.id }, include: { product: true } });
    if (again) {
      if (again.spaceId !== actor.spaceId) throw conflict();
      return { item: again, existed: false, name: again.product.name };
    }
    return db.$transaction(async (tx) => {
      const product = await productFor(tx, actor.spaceId, data.name);
      if (data.photo) await tx.product.update({ where: { id: product.id }, data: { picture: data.photo } });
      const waiting = await tx.shoppingItem.findFirst({ where: { productId: product.id, boughtAt: null } });
      if (waiting) return { item: waiting, existed: true, name: product.name };
      const item = await tx.shoppingItem.create({
        data: {
          id: input.id,
          spaceId: actor.spaceId,
          productId: product.id,
          addedById: actor.id,
          amount: data.amount,
          unit: data.unit,
          details: data.details,
          brand: data.brand,
          priority: data.priority,
        },
      });
      return { item, existed: false, name: product.name };
    });
  };

  // Двоє одночасно додають той самий продукт: другий впирається в унікальність і на повторі бачить рядок першого.
  try {
    return await attempt();
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    return attempt();
  }
}

async function lockItem(tx: Tx, actor: Member, itemId: string): Promise<ShoppingItem> {
  if (!isUuid(itemId)) throw notFound();
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "ShoppingItem" WHERE "id" = ${itemId}::uuid AND "spaceId" = ${actor.spaceId}::uuid FOR UPDATE`;
  if (rows.length === 0) throw notFound();
  return tx.shoppingItem.findUniqueOrThrow({ where: { id: itemId } });
}

/** Чужий чи неіснуючий рядок: 404 раніше, ніж обробник прочитає тіло. */
export async function findItem(db: Db, actor: Member, itemId: string) {
  if (!isUuid(itemId)) throw notFound();
  const item = await db.shoppingItem.findFirst({ where: { id: itemId, spaceId: actor.spaceId } });
  if (!item) throw notFound();
  return item;
}

/** «Змінити». Куплене вже в кошику: спершу «Повернути». */
export async function editItem(db: Db, now: Date, actor: Member, itemId: string, input: ItemInput) {
  const data = clean(input);
  try {
    return await db.$transaction(async (tx) => {
      const item = await lockItem(tx, actor, itemId);
      if (item.boughtAt) throw conflict();
      const product = await productFor(tx, actor.spaceId, data.name);
      if (product.id !== item.productId) {
        const waiting = await tx.shoppingItem.findFirst({ where: { productId: product.id, boughtAt: null } });
        if (waiting) throw conflict();
      }
      if (data.photo) await tx.product.update({ where: { id: product.id }, data: { picture: data.photo } });
      return tx.shoppingItem.update({
        where: { id: item.id },
        data: { productId: product.id, amount: data.amount, unit: data.unit, details: data.details, brand: data.brand, priority: data.priority },
      });
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict();
    throw error;
  }
}

/** «Видалити» з форми. Куплене не видаляємо: воно вже в запасах і в історії. */
export async function removeItem(db: Db, _now: Date, actor: Member, itemId: string) {
  await db.$transaction(async (tx) => {
    const item = await lockItem(tx, actor, itemId);
    if (item.boughtAt) throw conflict();
    await tx.shoppingItem.delete({ where: { id: item.id } });
  });
}

export type BoughtResult = { state: "bought" } | { state: "already"; by: Person | null } | { state: "returned" };

/**
 * Позначка «куплено» і «Повернути» (4.3). Їжа в тій самій транзакції стає «Є» з сьогоднішньою датою,
 * а повернення відновлює запаси точно такими, як були. Друга людина біля тієї ж полиці дістає «уже купили», а не помилку.
 */
export async function setBought(db: Db, now: Date, actor: Member, itemId: string, bought: boolean): Promise<BoughtResult> {
  return db.$transaction(async (tx) => {
    const item = await lockItem(tx, actor, itemId);
    const product = await tx.product.findUniqueOrThrow({ where: { id: item.productId } });
    const food = product.kind !== "NOT_FOOD";

    if (bought) {
      if (item.boughtAt) {
        const buyer = item.boughtById
          ? await tx.membership.findUnique({ where: { id: item.boughtById }, include: { user: { select: { displayName: true } } } })
          : null;
        return { state: "already", by: buyer ? person(buyer) : null };
      }
      const before = food ? await stockUp(tx, product, localDate(now, actor.space.timezone)) : null;
      await tx.shoppingItem.update({
        where: { id: item.id },
        data: { boughtAt: now, boughtById: actor.id, pantryBefore: before ?? Prisma.DbNull },
      });
      return { state: "bought" };
    }

    if (!item.boughtAt) return { state: "returned" };
    const before = item.pantryBefore as PantryBefore | null;
    if (food && before) {
      if ("absent" in before) await tx.pantryItem.deleteMany({ where: { productId: product.id } });
      else
        await tx.pantryItem.update({
          where: { productId: product.id },
          data: { level: before.level, place: before.place, acquiredAt: dateToDb(before.acquiredAt), eatDays: before.eatDays, note: before.note },
        });
    }
    // Поки покупка лежала в кошику, хтось додав той самий продукт знову: у списку він уже є, другий рядок зайвий.
    const waiting = await tx.shoppingItem.findFirst({ where: { productId: product.id, boughtAt: null } });
    if (waiting) await tx.shoppingItem.delete({ where: { id: item.id } });
    else await tx.shoppingItem.update({ where: { id: item.id }, data: { boughtAt: null, boughtById: null, pantryBefore: Prisma.DbNull } });
    return { state: "returned" };
  });
}

/**
 * Куплена їжа знову «Є», і термін рахуємо від дня покупки; свій термін продукту (eatDays) лишається.
 * Повертає, що було до того, щоб «Повернути» відновило саме це.
 */
export async function stockUp(tx: Tx, product: Product, day: string): Promise<PantryBefore> {
  const pantry = await tx.pantryItem.findUnique({ where: { productId: product.id } });
  const acquiredAt = dateToDb(day);
  await tx.pantryItem.upsert({
    where: { productId: product.id },
    create: { productId: product.id, spaceId: product.spaceId, level: "HAVE", place: product.place ?? defaultPlace(product.kind), acquiredAt },
    update: { level: "HAVE", acquiredAt },
  });
  return pantry
    ? { level: pantry.level, place: pantry.place, acquiredAt: dateFromDb(pantry.acquiredAt), eatDays: pantry.eatDays, note: pantry.note }
    : { absent: true };
}

function person(m: { id: string; plaid: Plaid | null; user: { displayName: string } }): Person {
  return { id: m.id, name: m.user.displayName, plaid: m.plaid };
}

/**
 * Екран «Покупки»: «Треба», «Хочеться», «У кошику» за сьогодні й «часто берете».
 * Куплене раніше сьогоднішнього дня з кошика зникає: похід у магазин скінчився.
 */
export async function shoppingList(db: Db, now: Date, actor: Member) {
  const tz = actor.space.timezone;
  const dayStart = zonedInstant(localDate(now, tz), "00:00", tz);
  const people = { include: { user: { select: { displayName: true } } } } as const;
  const rows = await db.shoppingItem.findMany({
    where: { spaceId: actor.spaceId, OR: [{ boughtAt: null }, { boughtAt: { gte: dayStart } }] },
    include: { product: true, addedBy: people, boughtBy: people },
    orderBy: { createdAt: "asc" },
  });

  const view = (row: (typeof rows)[number]): ItemView => ({
    id: row.id,
    name: row.product.name,
    amount: row.amount === null ? null : Number(row.amount),
    unit: row.unit,
    details: row.details,
    brand: row.brand,
    priority: row.priority,
    picture: pictureUrl(row.product.picture, now),
    addedBy: person(row.addedBy),
    boughtBy: row.boughtBy ? person(row.boughtBy) : null,
  });

  const waiting = rows.filter((r) => !r.boughtAt);
  const cart = rows.filter((r) => r.boughtAt).sort((a, b) => a.boughtAt!.getTime() - b.boughtAt!.getTime());

  const usual = await db.shoppingItem.groupBy({
    by: ["productId"],
    where: {
      spaceId: actor.spaceId,
      boughtAt: { gte: new Date(now.getTime() - USUAL_DAYS * DAY_MS) },
      productId: { notIn: waiting.map((r) => r.productId) },
    },
    _count: { _all: true },
    having: { productId: { _count: { gte: USUAL_MIN } } },
    orderBy: [{ _count: { productId: "desc" } }],
    take: USUAL_COUNT,
  });
  const usualProducts = await db.product.findMany({ where: { id: { in: usual.map((u) => u.productId) } } });
  const byId = new Map(usualProducts.map((p) => [p.id, p]));

  return {
    need: waiting.filter((r) => r.priority === "NEED").map(view),
    want: waiting.filter((r) => r.priority === "WANT").map(view),
    cart: cart.map(view),
    usual: usual.flatMap((u) => {
      const p = byId.get(u.productId);
      return p ? [{ name: p.name, picture: pictureUrl(p.picture, now) }] : [];
    }),
  };
}
