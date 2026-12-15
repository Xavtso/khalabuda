import { globSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashToken } from "@/domain/tokens";
import { resetDb, testDb } from "../helpers/db";
import { household, member, person } from "../helpers/people";

// T23 дивиться на застосунок так, як дивиться Оля: через усі маршрути API і повідомлення бота.
// Порівнюємо байти, а не поля, щоб витік не сховався в новому полі, про яке тест не знає.

const ROOT = path.resolve(import.meta.dirname, "../../src/app/api/v1");
type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

const routes = globSync("**/route.ts", { cwd: ROOT }).map((file) => {
  const dir = path.dirname(file);
  return { file, url: `/api/v1/${dir === "." ? "" : dir}`, params: [...dir.matchAll(/\[(\w+)\]/g)].map((m) => m[1]) };
});

async function call(token: string, method: string, url: string, params: Record<string, string>, body?: unknown) {
  const route = routes.find((r) => r.url === url);
  if (!route) throw new Error(`немає маршруту ${url}`);
  const mod = (await import(path.join(ROOT, route.file))) as Record<string, Handler>;
  const full = route.params.reduce((u, p) => u.replace(`[${p}]`, params[p]), `http://local${url}`);
  const res = await mod[method](
    new NextRequest(full, {
      method,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    { params: Promise.resolve(params) },
  );
  return `${res.status} ${await res.text()}`;
}

const WISHES = "/api/v1/spaces/[spaceId]/wishes";
const ONE = `${WISHES}/[wishId]`;
const GIFT = `${ONE}/reservation`;

describe("T23. Секрет подарунка", () => {
  const tokens: Record<"taras" | "olya" | "solomiia", string> = { taras: "", olya: "", solomiia: "" };
  const ids: Record<string, string> = {};
  const inputs: Record<string, unknown> = {};
  let spaceId = "";

  beforeAll(async () => {
    await resetDb();
    const [taras, olya, solomiia] = [await person("Тарас"), await person("Оля"), await person("Соломія")];
    spaceId = (await household(taras, [{ ...olya, plaid: "BLUE" }, { ...solomiia, plaid: "GREEN" }])).id;
    for (const [key, p] of [["taras", taras], ["olya", olya], ["solomiia", solomiia]] as const) {
      ids[key] = (await member(p.userId, spaceId)).id;
      tokens[key] = `t23-${key}`;
      await testDb.session.create({ data: { userId: p.userId, tokenHash: hashToken(tokens[key]), expiresAt: new Date(Date.now() + 86_400_000) } });
    }
    for (const [key, who, title, image] of [
      ["shoes", "olya", "Червоні туфлі", `${randomUUID()}.webp`],
      ["cup", "olya", "Велика чашка", null],
      ["socks", "olya", "Смішні шкарпетки", null],
      ["markers", "solomiia", "Фломастери", null],
      ["backpack", "taras", "Рюкзак", null],
    ] as const) {
      ids[key] = randomUUID();
      inputs[key] = { title, url: "https://shop.example/x", image, price: "2400", note: "38 розмір. Саме червоні" };
      const created = await call(tokens[who], "POST", WISHES, { spaceId }, { id: ids[key], ...(inputs[key] as object) });
      expect(created.startsWith("200 ")).toBe(true);
    }
  });

  afterAll(async () => {
    const { db } = await import("@/server/db");
    await db.$disconnect();
    await testDb.$disconnect();
  });

  /** Усе, що Оля може побачити: кожен GET без чужих id, її спроби дарувати своє, її повідомлення. */
  async function olyaSees() {
    const seen: string[] = [];
    for (const route of routes.filter((r) => r.params.every((p) => p === "spaceId"))) {
      const mod = (await import(path.join(ROOT, route.file))) as Record<string, Handler>;
      if (mod.GET) seen.push(`GET ${route.url}: ${await call(tokens.olya, "GET", route.url, { spaceId })}`);
    }
    for (const wish of ["shoes", "cup"]) {
      seen.push(`PUT ${wish}: ${await call(tokens.olya, "PUT", GIFT, { spaceId, wishId: ids[wish] })}`);
      seen.push(`DELETE ${wish}: ${await call(tokens.olya, "DELETE", GIFT, { spaceId, wishId: ids[wish] })}`);
      // Зберегти без змін: відповідь на зміну теж не має видати бронювання.
      seen.push(`PATCH ${wish}: ${await call(tokens.olya, "PATCH", ONE, { spaceId, wishId: ids[wish] }, inputs[wish])}`);
    }
    const notes = await testDb.notification.findMany({ where: { membershipId: ids.olya }, orderBy: { dedupeKey: "asc" } });
    seen.push(`бот: ${JSON.stringify(notes.map((n) => ({ type: n.type, payload: n.payload, key: n.dedupeKey })))}`);
    return seen;
  }

  it("Тарас дарує туфлі: Оля бачить байт у байт те саме, а решта бачить Тараса", async () => {
    const before = await olyaSees();
    expect(before.length).toBeGreaterThan(10);

    const reserved = await call(tokens.taras, "PUT", GIFT, { spaceId, wishId: ids.shoes });
    expect(reserved).toBe(`200 ${JSON.stringify({ giverId: ids.taras })}`);

    const after = await olyaSees();
    for (const [i, line] of before.entries()) expect(after[i]).toBe(line);

    // Бронювання справжнє: Соломія його бачить, інакше рівність вище нічого б не доводила.
    const board = JSON.parse((await call(tokens.solomiia, "GET", WISHES, { spaceId })).slice(4)) as { theirs: { id: string; giverId: string | null }[] };
    expect(board.theirs.find((w) => w.id === ids.shoes)?.giverId).toBe(ids.taras);
  });

  it("Оля видаляє заброньоване: відповідь як на звичайне, пише лише Тарасові", async () => {
    const reservedGone = await call(tokens.olya, "DELETE", ONE, { spaceId, wishId: ids.shoes });
    const freeGone = await call(tokens.olya, "DELETE", ONE, { spaceId, wishId: ids.cup });
    expect(reservedGone).toBe(freeGone);

    const notes = await testDb.notification.findMany({ where: { type: "wish.removed" } });
    expect(notes.map((n) => n.membershipId)).toEqual([ids.taras]);
    expect(JSON.stringify(notes[0].payload)).toContain("Червоні туфлі");
  });

  it("двоє разом натискають «Подарую»: виходить в одного, другий бачить, хто встиг", async () => {
    const [a, b] = await Promise.all([
      call(tokens.taras, "PUT", GIFT, { spaceId, wishId: ids.socks }),
      call(tokens.solomiia, "PUT", GIFT, { spaceId, wishId: ids.socks }),
    ]);
    const rows = await testDb.wishReservation.findMany({ where: { wishId: ids.socks } });
    expect(rows).toHaveLength(1);
    const winner = `200 ${JSON.stringify({ giverId: rows[0].reservedById })}`;
    expect([a, b]).toEqual([winner, winner]);

    // Той, хто не встиг, натискає ще раз пізніше: знову бачить, хто дарує, а не помилку.
    const late = rows[0].reservedById === ids.taras ? tokens.solomiia : tokens.taras;
    expect(await call(late, "PUT", GIFT, { spaceId, wishId: ids.socks })).toBe(winner);
  });
});
