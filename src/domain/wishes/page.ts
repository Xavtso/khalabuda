// Що взяти зі сторінки товару для «Нового бажання»: фото, назву, ціну. Без мережі: сторінку приносить сервер.

import { plainText } from "../recipes/schema-org";
import { priceText } from "./text";

const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
const attrValue = (tag: string, name: string) => {
  const m = attr(tag, name);
  return m ? plainText(m[2] ?? m[3] ?? m[4] ?? "") : null;
};

/** content усіх <meta property|name="…"> з цим іменем, у порядку на сторінці. */
function metas(html: string, names: string[]): string[] {
  const out: string[] = [];
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = (attrValue(tag, "property") ?? attrValue(tag, "name") ?? attrValue(tag, "itemprop") ?? "").toLowerCase();
    const content = attrValue(tag, "content");
    if (content && names.includes(key)) out.push(content);
  }
  return out;
}

/** Вузли JSON-LD сторінки, розгорнуті з масивів і @graph. */
function jsonLd(html: string): Record<string, unknown>[] {
  const nodes: Record<string, unknown>[] = [];
  const walk = (node: unknown, depth: number) => {
    if (!node || typeof node !== "object" || depth > 5) return;
    if (Array.isArray(node)) return node.forEach((n) => walk(n, depth + 1));
    const obj = node as Record<string, unknown>;
    nodes.push(obj);
    walk(obj["@graph"], depth + 1);
  };
  for (const m of html.matchAll(/<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      walk(JSON.parse(m[1]), 0);
    } catch {
      // Кривий JSON-LD на сторінках магазинів трапляється часто: просто пропускаємо.
    }
  }
  return nodes;
}

const isProduct = (node: Record<string, unknown>) => {
  const t = node["@type"];
  return (Array.isArray(t) ? t : [t]).includes("Product");
};

const urls = (value: unknown): string[] => {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(urls);
  if (value && typeof value === "object") return urls((value as Record<string, unknown>).url ?? (value as Record<string, unknown>).contentUrl);
  return [];
};

// Іконки, логотипи, лічильники й пікселі відстеження: це не фото товару.
const NOT_PHOTO = /\.svg(\?|$)|^data:|logo|icon|sprite|pixel|tracking|placeholder|blank\.|spacer/i;

/**
 * Кандидати на фото товару в порядку довіри: og:image, twitter:image, Product.image з JSON-LD,
 * далі великі <img> (оголошена ширина від 300 або без розміру). Відносні адреси рахуємо від сторінки.
 * Чи справді картинка велика, видно лише після завантаження: це перевіряє сервер.
 */
export function imageCandidates(html: string, pageUrl: string, limit = 8): string[] {
  const found = [
    ...metas(html, ["og:image", "og:image:url", "og:image:secure_url", "twitter:image", "twitter:image:src"]),
    ...jsonLd(html).filter(isProduct).flatMap((node) => urls(node.image)),
  ];
  for (const tag of html.match(/<img\b[^>]*>/gi) ?? []) {
    const width = Number(attrValue(tag, "width") ?? 0);
    const height = Number(attrValue(tag, "height") ?? 0);
    if ((width && width < 300) || (height && height < 300)) continue;
    const src = attrValue(tag, "data-src") ?? attrValue(tag, "src");
    if (src) found.push(src);
  }
  const out: string[] = [];
  for (const raw of found) {
    let url: string;
    try {
      url = new URL(raw.trim(), pageUrl).toString();
    } catch {
      continue;
    }
    if (!/^https?:/i.test(url) || NOT_PHOTO.test(url) || out.includes(url)) continue;
    out.push(url);
    if (out.length === limit) break;
  }
  return out;
}

/** Назва товару: og:title або Product.name, інакше <title> без хвоста « | Магазин». */
export function pageTitle(html: string, max: number): string | null {
  const product = jsonLd(html).find(isProduct);
  const title =
    metas(html, ["og:title"])[0] ??
    (typeof product?.name === "string" ? plainText(product.name) : null) ??
    plainText(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").split(/\s+[|–—·-]\s+/)[0];
  const clean = title?.replace(/\s+/g, " ").trim();
  if (!clean) return null;
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

/** Ціна з розмітки товару, лише в гривнях: «1 800 грн». Інша валюта чи нічого — null, людина впише сама. */
export function pagePrice(html: string): string | null {
  const offer = jsonLd(html)
    .filter(isProduct)
    .flatMap((node) => (Array.isArray(node.offers) ? node.offers : [node.offers]))
    .find((o): o is Record<string, unknown> => !!o && typeof o === "object");
  const amount = metas(html, ["product:price:amount", "og:price:amount"])[0] ?? offer?.price ?? offer?.lowPrice;
  const currency = metas(html, ["product:price:currency", "og:price:currency"])[0] ?? offer?.priceCurrency;
  if (String(currency ?? "UAH").toUpperCase() !== "UAH") return null;
  const value = Math.round(Number(String(amount ?? "").replace(",", ".").replace(/[^\d.]/g, "")));
  return Number.isFinite(value) && value > 0 ? priceText(String(value)) : null;
}
