import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { DomainError } from "@/domain/errors";
import { authenticate, signInitData, startSession } from "@/domain/session";
import { addDays, DAY_MS } from "@/domain/time";
import { resetDb, testDb } from "../helpers/db";

// T1. Підроблений вхід.
const BOT = "7000000001:real-bot-token";
const NOW = new Date("2026-12-15T10:00:00+02:00");
const unix = (at: Date) => String(Math.floor(at.getTime() / 1000));
const taras = JSON.stringify({ id: 1001, first_name: "Тарас", language_code: "uk" });
const fields = (over: Record<string, string> = {}) => ({
  auth_date: unix(new Date(NOW.getTime() - 60_000)),
  query_id: "AAHdF6IQAAAAAN0XohDhrOrc",
  user: taras,
  ...over,
});

async function rejected(promise: Promise<unknown>) {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(DomainError);
  expect((error as DomainError).code).toBe("unauthorized");
}

beforeEach(resetDb);
afterAll(() => testDb.$disconnect());

describe("T1. Підроблений вхід", () => {
  it("справжній initData дає сесію, і за токеном знаходиться та сама людина", async () => {
    const session = await startSession(testDb, NOW, { initData: signInitData(fields(), BOT), botToken: BOT });
    const user = await authenticate(testDb, NOW, session.token);
    expect(user.id).toBe(session.userId);
    expect(user.displayName).toBe("Тарас");

    // Другий вхід тієї ж людини не створює другого User.
    const again = await startSession(testDb, NOW, { initData: signInitData(fields(), BOT), botToken: BOT });
    expect(again.userId).toBe(session.userId);
    expect(await testDb.user.count()).toBe(1);
  });

  it("змінений user.id: 401", async () => {
    const signed = new URLSearchParams(signInitData(fields(), BOT));
    signed.set("user", taras.replace('"id":1001', '"id":1002'));
    await rejected(startSession(testDb, NOW, { initData: signed.toString(), botToken: BOT }));
  });

  it("підписано чужим токеном бота: 401", async () => {
    const initData = signInitData(fields(), "7000000002:other-bot-token");
    await rejected(startSession(testDb, NOW, { initData, botToken: BOT }));
  });

  it("позавчорашній auth_date: 401", async () => {
    const initData = signInitData(fields({ auth_date: unix(new Date(NOW.getTime() - 2 * DAY_MS)) }), BOT);
    await rejected(startSession(testDb, NOW, { initData, botToken: BOT }));
  });

  it("без підпису чи з порожнім токеном бота: 401", async () => {
    await rejected(startSession(testDb, NOW, { initData: new URLSearchParams(fields()).toString(), botToken: BOT }));
    await rejected(startSession(testDb, NOW, { initData: signInitData(fields(), ""), botToken: "" }));
  });

  it("прострочена сесія: 401", async () => {
    const session = await startSession(testDb, NOW, { initData: signInitData(fields(), BOT), botToken: BOT });
    await expect(authenticate(testDb, addDays(NOW, 29), session.token)).resolves.toBeTruthy();
    await rejected(authenticate(testDb, addDays(NOW, 30), session.token));
    await rejected(authenticate(testDb, NOW, "not-a-token"));
  });

  it("у базі лише хеш токена", async () => {
    const session = await startSession(testDb, NOW, { initData: signInitData(fields(), BOT), botToken: BOT });
    const stored = await testDb.session.findFirstOrThrow();
    expect(stored.tokenHash).not.toBe(session.token);
    expect(stored.tokenHash).not.toContain(session.token);
  });
});
