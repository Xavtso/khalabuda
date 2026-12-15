import { globSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashToken } from "@/domain/tokens";
import { resetDb, testDb } from "../helpers/db";
import { household, member, person } from "../helpers/people";

const ROOT = path.resolve(import.meta.dirname, "../../src/app/api/v1");
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

// Параметри без даних халабуди або з власним дозволом. Новий параметр мусить потрапити або сюди, або в ids.
const NOT_SPACE_SCOPED: Record<string, string> = {
  token: "запрошення: сам токен і є дозвіл зазирнути, його перевіряє T3",
};

type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

const routes = globSync("**/route.ts", { cwd: ROOT }).map((file) => {
  const dir = path.dirname(file);
  const params = [...dir.matchAll(/\[(\w+)\]/g)].map((m) => m[1]);
  return { file, url: `/api/v1/${dir === "." ? "" : dir}`, params };
});

describe("T2. Чужа халабуда", () => {
  let token = "";
  const ids: Record<string, string> = {};
  let ownSpaceId = "";

  beforeAll(async () => {
    await resetDb();
    const [taras, olya] = [await person("Тарас"), await person("Оля")];
    ownSpaceId = (await household(taras, [{ ...olya, plaid: "BLUE" }])).id;

    const [ihor, marta] = [await person("Ігор"), await person("Марта")];
    const foreign = await household(ihor, [{ ...marta, plaid: "TEAL" }]);
    ids.spaceId = foreign.id;
    ids.memberId = (await member(marta.userId, foreign.id)).id;
    const ihorHere = await member(ihor.userId, foreign.id);
    ids.taskId = (
      await testDb.task.create({ data: { spaceId: foreign.id, createdById: ihorHere.id, assigneeId: ids.memberId, title: "Чуже", status: "REQUESTED" } })
    ).id;
    const butter = await testDb.product.create({ data: { spaceId: foreign.id, name: "Масло", normalizedName: "масло", kind: "DAIRY" } });
    ids.itemId = (await testDb.shoppingItem.create({ data: { spaceId: foreign.id, productId: butter.id, addedById: ihorHere.id } })).id;
    ids.seriesId = (
      await testDb.taskSeries.create({
        data: { spaceId: foreign.id, createdById: ihorHere.id, title: "Чужа черга", freq: "DAILY", startDate: new Date("2026-12-15") },
      })
    ).id;

    ids.eventId = (
      await testDb.event.create({
        data: {
          spaceId: foreign.id,
          createdById: ihorHere.id,
          title: "Чужа подія",
          startsAt: new Date("2026-12-16T12:00:00Z"),
          endsAt: new Date("2026-12-16T13:00:00Z"),
        },
      })
    ).id;

    ids.recipeId = (await testDb.recipe.create({ data: { spaceId: foreign.id, title: "Чужі сирники", servings: 2 } })).id;
    ids.wishId = (await testDb.wish.create({ data: { spaceId: foreign.id, ownerId: ids.memberId, title: "Чужий рюкзак" } })).id;
    ids.receiptId = (await testDb.receipt.create({ data: { spaceId: foreign.id, uploadedById: ids.memberId, status: "REVIEW", source: "PDF" } })).id;
    ids.linkId = (await testDb.calendarLink.create({ data: { membershipId: ids.memberId, source: "ICS", label: "Чужий", secret: "v1:x" } })).id;

    token = "t2-session-token";
    await testDb.session.create({
      data: { userId: taras.userId, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 86_400_000) },
    });
  });

  afterAll(async () => {
    const { db } = await import("@/server/db");
    await db.$disconnect();
    await testDb.$disconnect();
  });

  it("маршрути знайдено", () => {
    expect(routes.length).toBeGreaterThan(5);
  });

  for (const route of routes.filter((r) => r.params.length > 0)) {
    it(`${route.url}`, async () => {
      const unknown = route.params.filter((p) => !(p in ids) && !(p in NOT_SPACE_SCOPED));
      expect(unknown, `параметр без фікстури в T2: ${unknown.join(", ")}`).toEqual([]);
      if (route.params.some((p) => p in NOT_SPACE_SCOPED)) return;

      const mod = (await import(path.join(ROOT, route.file))) as Partial<Record<(typeof METHODS)[number], Handler>>;
      for (const method of METHODS) {
        const handler = mod[method];
        if (!handler) continue;
        const call = async (values: Record<string, string>) => {
          const url = route.params.reduce((u, p) => u.replace(`[${p}]`, values[p]), `http://local${route.url}`);
          const req = new NextRequest(url, {
            method,
            headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
            body: method === "GET" || method === "DELETE" ? undefined : JSON.stringify({}),
          });
          const res = await handler(req, { params: Promise.resolve(values) });
          return { status: res.status, body: await res.text() };
        };

        const nobody = Object.fromEntries(route.params.map((p) => [p, randomUUID()]));
        const [theirs, missing] = [await call(ids), await call(nobody)];
        expect(theirs.status, `${method} ${route.url} з чужим id`).toBe(404);
        expect(theirs, `${method} ${route.url}: чуже й неіснуюче мусять бути однакові`).toEqual(missing);

        // Своя халабуда в адресі, а справа чи людина з чужої: те саме, що й неіснуюче.
        if (route.params.length > 1) {
          const mixed = { ...ids, spaceId: ownSpaceId };
          const mixedMissing = { ...nobody, spaceId: ownSpaceId };
          const [theirsHere, missingHere] = [await call(mixed), await call(mixedMissing)];
          expect(theirsHere.status, `${method} ${route.url} зі своєю халабудою й чужим id`).toBe(404);
          expect(theirsHere).toEqual(missingHere);
        }
      }
    });
  }
});
