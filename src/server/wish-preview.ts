import { createHash } from "node:crypto";
import sharp from "sharp";
import { WISH_TITLE_MAX } from "@/domain/wishes";
import { imageCandidates, pagePrice, pageTitle } from "@/domain/wishes/page";
import { signedFileUrl, storePhoto } from "./files";
import { safeFetch } from "./safe-fetch";

const MAX_BYTES = 5 * 1024 * 1024;
const CANDIDATES = 6;
const PHOTOS = 3;
// Менше — це іконка чи прев'юшка: на картці вішліста вона розпливеться.
const MIN_SIDE = 200;

/**
 * Посилання в «Новому бажанні»: до трьох фото зі сторінки, назва й ціна, якщо магазин їх розмітив.
 * Фото одразу копіюємо до себе: чужі адреси картинок живуть недовго, а тег img сходив би до магазину з телефона.
 * Магазин не віддав нічого — порожні фото, і форма працює далі зі «Своїм фото».
 */
export async function previewWish(url: string, now: Date) {
  const page = await safeFetch(url.trim(), { maxBytes: MAX_BYTES, accept: /text\/html|application\/xhtml\+xml/i });
  if (!page) return { photos: [], title: null, price: null };
  const html = page.body.toString("utf8");

  const loaded = await Promise.all(
    imageCandidates(html, page.url, CANDIDATES).map(async (candidate) => {
      const image = await safeFetch(candidate, { maxBytes: MAX_BYTES, accept: /^image\//i });
      if (!image) return null;
      const meta = await sharp(image.body, { limitInputPixels: 50_000_000 }).metadata().catch(() => null);
      if (!meta?.width || !meta.height || Math.min(meta.width, meta.height) < MIN_SIDE) return null;
      return image.body;
    }),
  );

  const photos: { name: string; url: string }[] = [];
  const seen = new Set<string>();
  for (const body of loaded) {
    if (!body) continue;
    // og:image і фото з розмітки товару часто той самий файл за різними адресами.
    const hash = createHash("sha1").update(body).digest("hex");
    if (seen.has(hash)) continue;
    seen.add(hash);
    const name = await storePhoto(body, "cover");
    if (name) photos.push({ name, url: signedFileUrl(name, now) });
    if (photos.length === PHOTOS) break;
  }
  return { photos, title: pageTitle(html, WISH_TITLE_MAX), price: pagePrice(html) };
}
