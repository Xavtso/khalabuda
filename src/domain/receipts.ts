import { Prisma, type Product, type ReceiptLine, type ReceiptSource } from "@/generated/prisma/client";
import { suggestName, type ParsedReceipt, type ReceiptLine as ParsedLine } from "@/receipts/parse-atb";
import type { Db } from "@/server/db";
import { conflict, isUniqueViolation, notFound } from "./errors";
import { isUuid, type Member } from "./members";
import { CATALOG, findInCatalog, normalizeName } from "./products/catalog";
import { pictureUrl, productFor, stockUp, type Tx } from "./shopping";
import { dayOfMonth, localDate, zonedInstant } from "./time";

// Чек (етап 9): спершу людина перевіряє, що прочитали, і лише тоді записуємо запаси й закриваємо покупки.
// Що людина виправила, запамʼятовуємо: наступний чек із того самого магазину питає менше.

/** Скільки варіантів показуємо в картці «Що таке …?», крім «Не їжа». */
const GUESSES = 2;

export type AddResult = { state: "review"; receiptId: string } | { state: "already" } | { state: "unreadable" };

export interface ReceiptGuess {
  name: string;
  picture: string | null;
}

export interface ReceiptQuestion {
  lineId: string;
  /** Як надруковано в чеку: «СИР К/М». */
  printed: string;
  guesses: ReceiptGuess[];
}

export interface ReceiptHomeLine {
  lineId: string;
  name: string;
  quantity: string | null;
  picture: string | null;
}

export interface ReceiptView {
  id: string;
  title: string;
  applied: boolean;
  /** false — сума рядків не зійшлась із підсумком: якийсь рядок могли не прочитати. */
  complete: boolean;
  questions: ReceiptQuestion[];
  home: ReceiptHomeLine[];
  /** «Не в запаси»: побутове й невпізнане, що парсер одразу відклав. */
  other: string[];
}

/** Відповідь на «Що таке …?»: назва продукту або null — «Не їжа». */
export interface ReceiptAnswer {
  lineId: string;
  name: string | null;
}

export interface ApplyInput {
  /** Рядки, з яких зняли галочку: їх не кладемо вдома. */
  off: string[];
  answers: ReceiptAnswer[];
}

// ---------- Текст ----------

const sentenceCase = (text: string) => {
  const lower = text.toLocaleLowerCase("uk");
  return lower.charAt(0).toLocaleUpperCase("uk") + lower.slice(1);
};

const decimal = (value: string | number) => String(value).replace(".", ",");

/** «2 шт», «0,84 кг», «350 г»: кількість із чека, а без неї — вага чи обʼєм із назви. */
export function quantityText(line: Pick<ParsedLine, "rawName" | "quantity">): string | null {
  if (!Number.isInteger(line.quantity)) return `${decimal(line.quantity)} кг`;
  if (line.quantity > 1) return `${line.quantity} шт`;
  const size = line.rawName.match(/(\d+(?:[.,]\d+)?)\s*(кг|г|мл|л|шт)(?![\p{L}])/iu);
  return size ? `${decimal(size[1])} ${size[2].toLocaleLowerCase("uk")}` : null;
}

/**
 * Продавець для штрихкоду. Коди на 2 магазин дає сам (вагове, своя випічка), тож без ПН продавця
 * вони нічого не означають: null — такий код не шукаємо й не запамʼятовуємо.
 */
function barcodeSeller(barcode: string, sellerId: string | null): string | null {
  if (!barcode.startsWith("2")) return "";
  return sellerId;
}

const firstWord = (text: string) => normalizeName(text).split(/[\s/.,-]+/)[0] ?? "";

/**
 * Варіанти для невідомого рядка: продукти халабуди й довідника з тим самим першим словом,
 * точний збіг слова першим («Сир» раніше за «Сир кисломолочний»). Не вистачило — назва як у чеку.
 * Самі за першим словом не вибираємо: «СИР К/М» не твердий сир, і помилку людина вже не побачила б.
 */
export function guessesFor(printed: string, own: { name: string; picture: string | null }[], now: Date): ReceiptGuess[] {
  const word = firstWord(printed);
  const found = new Map<string, ReceiptGuess>();
  if (word.length >= 3) {
    const pool = [
      ...own.map((p) => ({ name: p.name, names: [p.name], picture: pictureUrl(p.picture, now) })),
      ...CATALOG.map((e) => ({ name: e.name, names: [e.name, ...(e.also ?? [])], picture: pictureUrl(e.picture ?? null, now) })),
    ];
    for (const entry of pool) {
      const key = normalizeName(entry.name);
      if (!found.has(key) && entry.names.some((n) => firstWord(n) === word)) found.set(key, { name: entry.name, picture: entry.picture });
    }
  }
  const sorted = [...found.values()].sort((a, b) => Number(normalizeName(b.name) === word) - Number(normalizeName(a.name) === word));
  const guesses = sorted.slice(0, GUESSES);
  const asPrinted = sentenceCase(printed);
  if (guesses.length < GUESSES && !found.has(normalizeName(asPrinted))) guesses.push({ name: asPrinted, picture: null });
  return guesses;
}

// ---------- Новий чек ----------

/**
 * Продукт для рядка: штрихкод, потім те, що людина вже виправляла, потім свій продукт і довідник
 * за точною назвою. Не знайшли — null, і людина відповість у картці.
 */
async function matchLines(tx: Tx, spaceId: string, parsed: ParsedReceipt) {
  const keys = parsed.lines.map((l) => normalizeName(l.suggestedName));
  const codes = parsed.lines.flatMap((l) => (l.barcode ? [l.barcode] : []));
  const [barcodes, aliases, own] = await Promise.all([
    tx.productBarcode.findMany({ where: { spaceId, barcode: { in: codes } }, include: { product: true } }),
    tx.productAlias.findMany({ where: { spaceId, normalizedRaw: { in: keys } }, include: { product: true } }),
    tx.product.findMany({ where: { spaceId, normalizedName: { in: keys } } }),
  ]);

  const rows: Omit<Prisma.ReceiptLineCreateManyInput, "receiptId">[] = [];
  for (const line of parsed.lines) {
    const key = normalizeName(line.suggestedName);
    const seller = line.barcode ? barcodeSeller(line.barcode, parsed.sellerId) : null;
    let product: Product | null =
      (seller !== null && barcodes.find((b) => b.barcode === line.barcode && b.sellerId === seller)?.product) ||
      aliases.find((a) => a.normalizedRaw === key)?.product ||
      own.find((p) => p.normalizedName === key) ||
      null;
    if (!product && findInCatalog(line.suggestedName)) product = await productFor(tx, spaceId, line.suggestedName);
    rows.push({
      spaceId,
      position: line.index,
      rawText: line.rawName,
      quantity: quantityText(line),
      barcode: line.barcode,
      productId: product?.id ?? null,
      // Пакет чи порошок парсер одразу відкладає: про них не питаємо.
      skipped: !product && !line.inPantry,
    });
  }
  return rows;
}

/**
 * Прочитаний чек чекає перевірки. Той самий чек (ФН каси й номер) удруге не застосовується,
 * хоч би спершу був PDF, а потім фото. Незакінчену перевірку замінює свіжіше завантаження:
 * інакше покинута чернетка тримала б цей чек назавжди.
 */
export async function addReceipt(db: Db, now: Date, actor: Member, parsed: ParsedReceipt, source: ReceiptSource): Promise<AddResult> {
  if (parsed.lines.length === 0) return { state: "unreadable" };
  const at = parsed.purchasedAt;
  // Секунди теж: молоко, додане в список за хвилину до каси, інакше лишилося б «пізнішим» за покупку.
  const purchasedAt = at ? new Date(zonedInstant(at.slice(0, 10), at.slice(11, 16), actor.space.timezone).getTime() + Number(at.slice(17, 19) || 0) * 1000) : null;

  const attempt = () =>
    db.$transaction(async (tx): Promise<AddResult> => {
      if (parsed.fiscalKey) {
        const same = await tx.receipt.findUnique({ where: { spaceId_fiscalKey: { spaceId: actor.spaceId, fiscalKey: parsed.fiscalKey } } });
        if (same?.status === "APPLIED") return { state: "already" };
        if (same) await tx.receipt.delete({ where: { id: same.id } });
      }
      const lines = await matchLines(tx, actor.spaceId, parsed);
      const receipt = await tx.receipt.create({
        data: {
          spaceId: actor.spaceId,
          uploadedById: actor.id,
          status: "REVIEW",
          fiscalKey: parsed.fiscalKey,
          purchasedAt,
          source,
          sellerId: parsed.sellerId,
          complete: parsed.totalMatches,
        },
      });
      await tx.receiptLine.createMany({ data: lines.map((l) => ({ ...l, receiptId: receipt.id })) });
      return { state: "review", receiptId: receipt.id };
    });

  // Той самий чек двічі одночасно: другий упирається в унікальний ФН і на повторі бачить перший.
  try {
    return await attempt();
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    return attempt();
  }
}

// ---------- Перевірка ----------

/** До запису чек бачить лише той, хто його завантажив (схема). Чуже й неіснуюче — та сама 404. */
export async function ownReceipt(db: Db | Tx, actor: Member, receiptId: string) {
  if (!isUuid(receiptId)) throw notFound();
  const receipt = await db.receipt.findFirst({
    where: { id: receiptId, spaceId: actor.spaceId, uploadedById: actor.id },
    include: { lines: { include: { product: true }, orderBy: { position: "asc" } } },
  });
  if (!receipt) throw notFound();
  return receipt;
}

const printedOf = (line: ReceiptLine) => suggestName(line.rawText);

export async function receiptView(db: Db, now: Date, actor: Member, receiptId: string): Promise<ReceiptView> {
  const receipt = await ownReceipt(db, actor, receiptId);
  const tz = actor.space.timezone;
  const title = `Чек за ${dayOfMonth(localDate(receipt.purchasedAt ?? receipt.createdAt, tz))}`;
  const view: ReceiptView = { id: receipt.id, title, applied: receipt.status === "APPLIED", complete: receipt.complete, questions: [], home: [], other: [] };
  if (view.applied) return view;

  const unknown = receipt.lines.filter((l) => !l.productId && !l.skipped);
  const own = unknown.length ? await db.product.findMany({ where: { spaceId: actor.spaceId, kind: { not: "NOT_FOOD" } }, orderBy: { name: "asc" } }) : [];
  for (const line of receipt.lines) {
    if (line.product && line.product.kind !== "NOT_FOOD") {
      view.home.push({ lineId: line.id, name: line.product.name, quantity: line.quantity, picture: pictureUrl(line.product.picture, now) });
    } else if (line.product) {
      view.other.push(line.product.name);
    } else if (line.skipped) {
      view.other.push(sentenceCase(printedOf(line)));
    } else {
      view.questions.push({ lineId: line.id, printed: printedOf(line), guesses: guessesFor(printedOf(line), own, now) });
    }
  }
  return view;
}

/** «Не їжа»: продукт із назвою як у чеку, щоб наступного разу рядок одразу ліг у «Не в запаси». */
async function notFoodProduct(tx: Tx, spaceId: string, printed: string): Promise<Product> {
  const name = sentenceCase(printed);
  return tx.product.upsert({
    where: { spaceId_normalizedName: { spaceId, normalizedName: normalizeName(name) } },
    create: { spaceId, name, normalizedName: normalizeName(name), kind: "NOT_FOOD" },
    update: {},
  });
}

/** Відповідь людини стає памʼяттю халабуди: за назвою з чека і, де можна, за штрихкодом. */
async function remember(tx: Tx, spaceId: string, sellerId: string | null, line: ReceiptLine, productId: string) {
  const normalizedRaw = normalizeName(printedOf(line));
  await tx.productAlias.upsert({
    where: { spaceId_normalizedRaw: { spaceId, normalizedRaw } },
    create: { spaceId, normalizedRaw, productId },
    update: { productId },
  });
  const seller = line.barcode ? barcodeSeller(line.barcode, sellerId) : null;
  if (!line.barcode || seller === null) return;
  await tx.productBarcode.upsert({
    where: { spaceId_barcode_sellerId: { spaceId, barcode: line.barcode, sellerId: seller } },
    create: { spaceId, barcode: line.barcode, sellerId: seller, productId },
    update: { productId },
  });
}

/**
 * «Покласти вдома» однією транзакцією: відповіді запамʼятали, їжа в запасах із днем покупки,
 * відкриті покупки цих продуктів закриті на того, хто завантажив чек. Подвійне натискання нічого не повторює.
 */
export async function applyReceipt(db: Db, now: Date, actor: Member, receiptId: string, input: ApplyInput): Promise<{ state: "applied" }> {
  if (!isUuid(receiptId)) throw notFound();
  return db.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "Receipt"
      WHERE "id" = ${receiptId}::uuid AND "spaceId" = ${actor.spaceId}::uuid AND "uploadedById" = ${actor.id}::uuid
      FOR UPDATE`;
    if (locked.length === 0) throw notFound();
    const receipt = await ownReceipt(tx, actor, receiptId);
    if (receipt.status === "APPLIED") return { state: "applied" };
    if (receipt.status !== "REVIEW") throw conflict();

    const off = new Set(input.off);
    const answers = new Map(input.answers.map((a) => [a.lineId, a.name]));
    const kept: { line: ReceiptLine; product: Product; home: boolean }[] = [];
    for (const line of receipt.lines) {
      if (off.has(line.id)) continue;
      if (line.product) {
        kept.push({ line, product: line.product, home: line.product.kind !== "NOT_FOOD" });
        continue;
      }
      if (line.skipped || !answers.has(line.id)) continue;
      const name = answers.get(line.id) ?? null;
      const product = name === null ? await notFoodProduct(tx, actor.spaceId, printedOf(line)) : await productFor(tx, actor.spaceId, name);
      await remember(tx, actor.spaceId, receipt.sellerId, line, product.id);
      await tx.receiptLine.update({ where: { id: line.id }, data: { productId: product.id } });
      kept.push({ line, product, home: name !== null && product.kind !== "NOT_FOOD" });
    }
    // Відхилені й невпізнані рядки не зберігаємо (схема): лишається лише те, що лягло вдома чи закрило покупку.
    await tx.receiptLine.deleteMany({ where: { receiptId, id: { notIn: kept.map((k) => k.line.id) } } });

    // Купили тоді, коли надруковано в чеку: похід у статистиці не має зсунутися на час, коли чек дійшли перевірити.
    const boughtAt = receipt.purchasedAt && receipt.purchasedAt <= now ? receipt.purchasedAt : now;
    const day = localDate(boughtAt, actor.space.timezone);
    const products = new Map<string, { product: Product; home: boolean }>();
    for (const k of kept) {
      const seen = products.get(k.product.id);
      products.set(k.product.id, { product: k.product, home: k.home || (seen?.home ?? false) });
    }
    for (const { product, home } of products.values()) {
      const before = home ? await stockUp(tx, product, day) : null;
      // Що додали в список уже після походу, цим чеком не куплене. Чек точний до секунди,
      // тож додане впродовж тієї самої секунди ще вважаємо «до каси».
      await tx.shoppingItem.updateMany({
        where: { spaceId: actor.spaceId, productId: product.id, boughtAt: null, createdAt: { lt: new Date(boughtAt.getTime() + 1000) } },
        data: { boughtAt, boughtById: actor.id, pantryBefore: before ?? Prisma.DbNull },
      });
    }
    await tx.receipt.update({ where: { id: receipt.id }, data: { status: "APPLIED" } });
    return { state: "applied" };
  });
}

/** «Скасувати»: чернетка зникає, і той самий чек можна завантажити знову. Записаний чек не чіпаємо. */
export async function cancelReceipt(db: Db, _now: Date, actor: Member, receiptId: string): Promise<{ ok: true }> {
  const receipt = await ownReceipt(db, actor, receiptId);
  if (receipt.status !== "APPLIED") await db.receipt.deleteMany({ where: { id: receipt.id, status: { not: "APPLIED" } } });
  return { ok: true };
}
