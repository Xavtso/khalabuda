import { promises as dns, type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

// Адресу (рецепт, фото бажання, згодом ICS) вибирає людина, тож сервер не має дати нею зазирнути у внутрішню мережу.
// Адресу перевіряємо в момент зʼєднання (lookup), а не до нього: так не обійти підміною DNS між перевіркою і запитом.

const PRIVATE = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const)
  PRIVATE.addSubnet(net, prefix, "ipv4");
for (const [net, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
  ["64:ff9b::", 96],
  ["2001:db8::", 32],
] as const)
  PRIVATE.addSubnet(net, prefix, "ipv6");

export function isPublicAddress(address: string): boolean {
  const mapped = address.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return isPublicAddress(mapped[1]);
  const family = isIP(address);
  if (!family) return false;
  return !PRIVATE.check(address, family === 4 ? "ipv4" : "ipv6");
}

class Blocked extends Error {}

/**
 * Мережа, через яку ходить safeFetch. У проді системний DNS і жодних винятків.
 * Тест T24 підміняє DNS і піднімає «чужий сайт» на ::1, бо справжнього зовнішнього сервера в тесті немає.
 */
export interface Network {
  resolve(hostname: string): Promise<LookupAddress[]>;
  /** Адреси, які вважаємо зовнішніми попри правила: лише тестовий «чужий сайт». */
  trusted: readonly string[];
  /** Порти, крім 80 і 443: лише для тестового сайту. */
  ports: readonly string[];
}

const SYSTEM: Network = { resolve: (hostname) => dns.lookup(hostname, { all: true }), trusted: [], ports: [] };

const reachable = (net: Network, address: string) => net.trusted.includes(address) || isPublicAddress(address);

function safeLookup(net: Network): LookupFunction {
  return (hostname, options, callback) => {
    net.resolve(hostname).then(
      (list) => {
        if (list.length === 0 || list.some((a) => !reachable(net, a.address))) return callback(new Blocked(hostname), "", 0);
        if (options.all) return (callback as unknown as (e: null, a: LookupAddress[]) => void)(null, list);
        callback(null, list[0].address, list[0].family);
      },
      (error: NodeJS.ErrnoException) => callback(error, "", 0),
    );
  };
}

// Пʼять секунд на все разом, з перенаправленнями: тайм-аут сокета рахує лише тишу, і повільна сторінка тримала б запит без кінця.
const TIMEOUT_MS = 5000;
const REDIRECTS = 3;

/**
 * Тіло відповіді й адреса після перенаправлень, або null: не http(s), внутрішня адреса, завелике,
 * не той тип, помилка мережі. Адреса потрібна, щоб відносні посилання на фото рахувати від справжньої сторінки.
 */
export async function safeFetch(
  raw: string,
  options: { maxBytes: number; accept: RegExp; net?: Network },
): Promise<{ body: Buffer; url: string } | null> {
  const result = await fetchChecked(raw, options);
  return "body" in result ? result : null;
}

// Сервер каже, що такої адреси більше немає або її закрили: повторювати марно.
const GONE = new Set([401, 403, 404, 410]);

/**
 * Те саме, що safeFetch, але з причиною невдачі: «gone» — адресу закрили (календар відкликали),
 * «failed» — усе інше, і завтра може вийти.
 */
export async function fetchChecked(
  raw: string,
  { maxBytes, accept, net = SYSTEM }: { maxBytes: number; accept: RegExp; net?: Network },
): Promise<{ body: Buffer; url: string } | { failed: "gone" | "failed" }> {
  const failed = { failed: "failed" } as const;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return failed;
  }
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  for (let hop = 0; hop <= REDIRECTS; hop++) {
    if (url.protocol !== "http:" && url.protocol !== "https:") return failed;
    if (url.username || url.password) return failed;
    if (url.port && url.port !== "80" && url.port !== "443" && !net.ports.includes(url.port)) return failed;
    const host = url.hostname.replace(/^\[|\]$/g, "");
    // Голу IP-адресу Node не пропускає через lookup, тож її перевіряємо тут.
    if (isIP(host) && !reachable(net, host)) return failed;

    const result = await once(url, maxBytes, accept, signal, net).catch(() => null);
    if (!result) return failed;
    if ("status" in result) return { failed: GONE.has(result.status) ? "gone" : "failed" };
    if ("redirect" in result) {
      try {
        url = new URL(result.redirect, url);
      } catch {
        return failed;
      }
      continue;
    }
    return { body: result.body, url: url.toString() };
  }
  return failed;
}

function once(
  url: URL,
  maxBytes: number,
  accept: RegExp,
  signal: AbortSignal,
  net: Network,
): Promise<{ body: Buffer } | { redirect: string } | { status: number } | null> {
  const client = url.protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    const req = client.get(
      url,
      {
        lookup: safeLookup(net),
        signal,
        headers: { "User-Agent": "Mozilla/5.0 (compatible; page-reader)", Accept: "text/html,image/*;q=0.9,*/*;q=0.5" },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          return resolve({ redirect: res.headers.location });
        }
        if (status !== 200) {
          res.resume();
          return resolve({ status });
        }
        if (!accept.test(res.headers["content-type"] ?? "")) {
          res.resume();
          return resolve(null);
        }
        if (Number(res.headers["content-length"] ?? 0) > maxBytes) {
          res.destroy();
          return resolve(null);
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) {
            res.destroy();
            resolve(null);
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => resolve({ body: Buffer.concat(chunks) }));
        res.on("error", reject);
      },
    );
    req.on("error", reject);
  });
}
