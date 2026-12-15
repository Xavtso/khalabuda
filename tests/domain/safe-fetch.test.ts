import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { safeFetch, type Network } from "@/server/safe-fetch";

// Справжнього інтернету в тесті немає, тож «чужий магазин» живе на ::1, і лише ця адреса вважається зовнішньою.
// «Внутрішній сервіс» на 127.0.0.1 рахує кожен запит: туди не має дійти жоден.

const listen = (server: Server, host: string) =>
  new Promise<number>((resolve) => server.listen(0, host, () => resolve((server.address() as AddressInfo).port)));

describe("T24. Чужа сторінка", () => {
  let inside = 0;
  let insidePort = 0;
  let shopPort = 0;
  let bigSent = 0;
  const servers: Server[] = [];
  let net: Network;
  const page = { maxBytes: 5 * 1024 * 1024, accept: /text\/html/i };

  beforeAll(async () => {
    const internal = createServer((_req, res) => {
      inside++;
      res.end("секрет");
    });
    const shop = createServer((req, res) => {
      const path = req.url ?? "/";
      if (path === "/page") return res.writeHead(200, { "content-type": "text/html" }).end("<h1>Рюкзак</h1>");
      if (path === "/to-inside") return res.writeHead(302, { location: `http://127.0.0.1:${insidePort}/secret` }).end();
      if (path === "/to-inside-name") return res.writeHead(302, { location: `http://inside.test:${insidePort}/secret` }).end();
      if (path === "/to-metadata") return res.writeHead(302, { location: "http://169.254.169.254/latest/meta-data/" }).end();
      if (path === "/big") {
        // 50 МБ без Content-Length: зупинити мусить лічильник, а не заголовок.
        res.writeHead(200, { "content-type": "text/html" });
        const chunk = Buffer.alloc(64 * 1024, 97);
        const push = () => {
          while (bigSent < 50 * 1024 * 1024) {
            bigSent += chunk.length;
            if (!res.write(chunk)) return void res.once("drain", push);
          }
          res.end();
        };
        res.on("close", () => res.removeAllListeners("drain"));
        return push();
      }
      if (path === "/drip") {
        // По байту що 300 мс: тиші немає, тож тайм-аут сокета тут не спрацював би.
        res.writeHead(200, { "content-type": "text/html" });
        const timer = setInterval(() => res.write("."), 300);
        return res.on("close", () => clearInterval(timer));
      }
      // /silent: мовчить, доки клієнт не піде.
    });
    servers.push(internal, shop);
    insidePort = await listen(internal, "127.0.0.1");
    shopPort = await listen(shop, "::1");

    const dns: Record<string, { address: string; family: number }[]> = {
      "shop.test": [{ address: "::1", family: 6 }],
      "inside.test": [{ address: "127.0.0.1", family: 4 }],
    };
    net = {
      resolve: async (host) => {
        if (!dns[host]) throw Object.assign(new Error("ENOTFOUND"), { code: "ENOTFOUND" });
        return dns[host];
      },
      trusted: ["::1"],
      ports: [String(shopPort), String(insidePort)],
    };
  });

  afterAll(async () => {
    for (const server of servers) {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it("звичайну сторінку магазину забирає", async () => {
    const result = await safeFetch(`http://shop.test:${shopPort}/page`, { ...page, net });
    expect(result?.body.toString()).toBe("<h1>Рюкзак</h1>");
  });

  const refused = [
    ["127.0.0.1", () => `http://127.0.0.1:${insidePort}/secret`],
    ["169.254.169.254", () => "http://169.254.169.254/latest/meta-data/"],
    ["file://", () => "file:///etc/passwd"],
    ["перенаправлення на 127.0.0.1", () => `http://shop.test:${shopPort}/to-inside`],
    ["перенаправлення на імʼя з внутрішньою адресою", () => `http://shop.test:${shopPort}/to-inside-name`],
    ["перенаправлення на 169.254.169.254", () => `http://shop.test:${shopPort}/to-metadata`],
    ["імʼя, що вказує на 127.0.0.1", () => `http://inside.test:${insidePort}/secret`],
  ] as const;

  for (const [label, url] of refused) {
    it(`${label}: відмова одразу, всередину ні запиту`, async () => {
      const started = performance.now();
      const result = await safeFetch(url(), { ...page, net });
      expect(result).toBeNull();
      expect(performance.now() - started).toBeLessThan(500);
      expect(inside).toBe(0);
    });
  }

  it("відповідь на 50 МБ обриває на 5 МБ", async () => {
    const started = performance.now();
    const result = await safeFetch(`http://shop.test:${shopPort}/big`, { ...page, net });
    expect(result).toBeNull();
    expect(performance.now() - started).toBeLessThan(2000);
    expect(bigSent).toBeLessThan(50 * 1024 * 1024);
  });

  it("сторінка, що мовчить або цідить по байту, отримує 5 секунд на все", { timeout: 15_000 }, async () => {
    const started = performance.now();
    const [silent, drip] = await Promise.all([
      safeFetch(`http://shop.test:${shopPort}/silent`, { ...page, net }),
      safeFetch(`http://shop.test:${shopPort}/drip`, { ...page, net }),
    ]);
    expect(silent).toBeNull();
    expect(drip).toBeNull();
    expect(performance.now() - started).toBeLessThan(6000);
    expect(inside).toBe(0);
  });
});
