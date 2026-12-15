import type { Db } from "@/server/db";
import { signedFileUrl } from "@/server/files";
import { invalid, isUniqueViolation, notFound } from "./errors";
import { isUuid, type Member } from "./members";
import { notify } from "./notifications";
import { priceText } from "./wishes/text";

// Вішліст (4.6): власник бажання ніколи не дізнається, що його дарують і хто.
// Тому бронювання для власних бажань навіть не читаємо з бази, а не просто ховаємо в інтерфейсі.

export const WISH_TITLE_MAX = 80;
const NOTE_MAX = 1000;
const PRICE_MAX = 40;
const URL_MAX = 500;
const PHOTO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/;

export interface WishInput {
  title: string;
  url: string | null;
  /** Своє фото або вибране зі сторінки: імʼя файлу з /photos чи /wishes/preview. */
  image: string | null;
  price: string | null;
  note: string | null;
}

function clean(input: WishInput) {
  const title = input.title.trim().replace(/\s+/g, " ");
  const url = input.url?.trim() || null;
  const note = input.note?.trim() || null;
  const price = input.price?.trim() ? priceText(input.price.trim().replace(/\s+/g, " ")) : null;
  if (!title || title.length > WISH_TITLE_MAX) throw invalid();
  if (url && (url.length > URL_MAX || !/^https?:\/\/\S+$/i.test(url))) throw invalid();
  if (input.image && !PHOTO.test(input.image)) throw invalid();
  if ((note?.length ?? 0) > NOTE_MAX || (price?.length ?? 0) > PRICE_MAX) throw invalid();
  return { title, url, imageKey: input.image, priceNote: price, note };
}

type WishRow = { id: string; ownerId: string; title: string; url: string | null; imageKey: string | null; priceNote: string | null; note: string | null };

const view = (wish: WishRow, now: Date) => ({
  id: wish.id,
  ownerId: wish.ownerId,
  title: wish.title,
  note: wish.note,
  price: wish.priceNote,
  url: wish.url,
  /** Імʼя файлу: форма «Змінити» віддає його назад, якщо фото не міняли. */
  photo: wish.imageKey,
  image: wish.imageKey ? signedFileUrl(wish.imageKey, now) : null,
});

const ORDER = [{ createdAt: "asc" as const }, { id: "asc" as const }];

/**
 * Усі вішлісти халабуди. Свої бажання — без жодного слова про бронювання;
 * чужі — з тим, хто дарує (giverId), бо решта мусить бачити, щоб не купити двічі.
 */
export async function wishBoard(db: Db, now: Date, actor: Member) {
  const [mine, theirs] = await Promise.all([
    db.wish.findMany({ where: { spaceId: actor.spaceId, ownerId: actor.id }, orderBy: ORDER }),
    db.wish.findMany({
      where: { spaceId: actor.spaceId, ownerId: { not: actor.id }, owner: { leftAt: null } },
      include: { reservation: { include: { reservedBy: { select: { leftAt: true } } } } },
      orderBy: ORDER,
    }),
  ]);
  return {
    mine: mine.map((w) => view(w, now)),
    theirs: theirs.map((w) => ({
      ...view(w, now),
      // Хто вийшов з халабуди, той уже не дарує: бажання знову вільне.
      giverId: w.reservation && !w.reservation.reservedBy.leftAt ? w.reservation.reservedById : null,
    })),
  };
}

/** Своє бажання. Чуже чи неіснуюче — однакова 404. */
export async function ownWish(db: Db, actor: Member, wishId: string) {
  if (!isUuid(wishId)) throw notFound();
  const wish = await db.wish.findFirst({ where: { id: wishId, spaceId: actor.spaceId, ownerId: actor.id } });
  if (!wish) throw notFound();
  return wish;
}

/**
 * Чуже бажання, яке можна дарувати. Своє дає ту саму 404, що й неіснуюче,
 * щоб власник навіть помилкою не дізнався, заброньоване воно чи ні.
 */
async function giftable(db: Db, actor: Member, wishId: string) {
  if (!isUuid(wishId)) throw notFound();
  const wish = await db.wish.findFirst({ where: { id: wishId, spaceId: actor.spaceId, ownerId: { not: actor.id }, owner: { leftAt: null } } });
  if (!wish) throw notFound();
  return wish;
}

/** «Додати у вішліст». Повтор із тим самим id нічого не створює вдруге. */
export async function createWish(db: Db, now: Date, actor: Member, input: WishInput & { id: string }) {
  if (!isUuid(input.id)) throw invalid();
  const data = clean(input);
  const again = await db.wish.findUnique({ where: { id: input.id } });
  if (again) {
    if (again.spaceId !== actor.spaceId || again.ownerId !== actor.id) throw invalid();
    return view(again, now);
  }
  const wish = await db.wish
    .create({ data: { id: input.id, spaceId: actor.spaceId, ownerId: actor.id, ...data } })
    .catch(async (error: unknown) => {
      if (!isUniqueViolation(error)) throw error;
      return ownWish(db, actor, input.id);
    });
  return view(wish, now);
}

/** «Змінити». Лише своє. */
export async function updateWish(db: Db, now: Date, actor: Member, wishId: string, input: WishInput) {
  await ownWish(db, actor, wishId);
  const data = clean(input);
  return view(await db.wish.update({ where: { id: wishId }, data }), now);
}

/**
 * «Видалити». Відповідь та сама, чи хтось дарував, чи ні.
 * Якщо дарували, пише лише тому, хто дарує (4.6): він уже міг шукати подарунок.
 */
export async function deleteWish(db: Db, now: Date, actor: Member, wishId: string) {
  const wish = await ownWish(db, actor, wishId);
  await db.$transaction(async (tx) => {
    const reservation = await tx.wishReservation.findUnique({ where: { wishId: wish.id } });
    await tx.wish.delete({ where: { id: wish.id } });
    if (!reservation || reservation.reservedById === actor.id) return;
    const owner = await tx.membership.findUniqueOrThrow({ where: { id: actor.id }, include: { user: { select: { displayName: true } } } });
    await notify(
      tx,
      now,
      reservation.reservedById,
      "wish.removed",
      { text: `${owner.user.displayName} прибирає «${wish.title}» з вішліста. Цей подарунок можна не шукати.`, open: "/wishes", button: "Відкрити вішліст" },
      `wish.removed:${wish.id}`,
    );
  });
  return { ok: true };
}

/**
 * «Подарую». Двоє натиснули разом: бронює той, хто встиг першим, а другому повертаємо, хто це.
 * giverId у відповіді — хто дарує тепер.
 */
export async function reserveWish(db: Db, now: Date, actor: Member, wishId: string) {
  const wish = await giftable(db, actor, wishId);
  const current = await db.wishReservation.findUnique({ where: { wishId: wish.id }, include: { reservedBy: { select: { leftAt: true } } } });
  if (current && !current.reservedBy.leftAt) return { giverId: current.reservedById };
  try {
    if (current) {
      // Попередній дарувальник вийшов з халабуди: місце вільне, забираємо, лише якщо ніхто не встиг раніше.
      const taken = await db.wishReservation.updateMany({
        where: { wishId: wish.id, reservedById: current.reservedById },
        data: { reservedById: actor.id, createdAt: now },
      });
      if (taken.count === 1) return { giverId: actor.id };
    } else {
      await db.wishReservation.create({ data: { wishId: wish.id, spaceId: actor.spaceId, reservedById: actor.id, createdAt: now } });
      return { giverId: actor.id };
    }
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
  }
  const winner = await db.wishReservation.findUniqueOrThrow({ where: { wishId: wish.id } });
  return { giverId: winner.reservedById };
}

/** «Передумав дарувати». Знімає лише своє бронювання. */
export async function unreserveWish(db: Db, _now: Date, actor: Member, wishId: string) {
  const wish = await giftable(db, actor, wishId);
  await db.wishReservation.deleteMany({ where: { wishId: wish.id, reservedById: actor.id } });
  return { ok: true };
}
