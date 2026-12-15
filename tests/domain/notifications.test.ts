import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { deliverDue, notify, SendFailure, type OutgoingMessage, type Sender } from "@/domain/notifications";
import { createTask } from "@/domain/tasks";
import { resetDb, testDb } from "../helpers/db";
import { NOW, household, member, person } from "../helpers/people";

beforeEach(resetDb);
afterAll(() => testDb.$disconnect());

/** Підмінений Telegram: записує надіслане, а відповідає так, як скажуть. */
function fakeTelegram(answers: (() => void)[] = []) {
  const sent: { chatId: string; message: OutgoingMessage }[] = [];
  let calls = 0;
  const sender: Sender = {
    async send(chatId, message) {
      const answer = answers[calls++];
      // Мережа не миттєва: другий worker має шанс схопити той самий запис, якщо черга дозволяє.
      await new Promise((r) => setTimeout(r, 20));
      answer?.();
      sent.push({ chatId, message });
    },
  };
  return { sender, sent, calls: () => calls };
}

async function couple() {
  const [olya, taras] = [await person("Оля"), await person("Тарас")];
  for (const [p, tg] of [[olya, "1001"], [taras, "1002"]] as const) {
    await testDb.authIdentity.create({ data: { userId: p.userId, provider: "TELEGRAM", providerUserId: tg } });
  }
  const space = await household(olya, [{ ...taras, plaid: "BLUE" }]);
  return { olya: await member(olya.userId, space.id), taras: await member(taras.userId, space.id) };
}

const at = (iso: string) => new Date(iso);

describe("T7. Сповіщення", () => {
  it("два worker беруть чергу одночасно: одне повідомлення", async () => {
    const { taras } = await couple();
    await notify(testDb, NOW, taras.id, "task.request", { text: "Оля просить: Винести сміття" }, "k1");
    await notify(testDb, NOW, taras.id, "task.request", { text: "Оля просить: Винести сміття" }, "k1");

    const telegram = fakeTelegram();
    await Promise.all([deliverDue(testDb, NOW, telegram.sender), deliverDue(testDb, NOW, telegram.sender)]);

    expect(telegram.sent).toEqual([{ chatId: "1002", message: { text: "Оля просить: Винести сміття" } }]);
    expect(await testDb.notification.count({ where: { sentAt: null } })).toBe(0);
  });

  it("429: повтор у вказаний час", async () => {
    const { taras } = await couple();
    await notify(testDb, NOW, taras.id, "task.request", { text: "просьба" }, "k2");
    const telegram = fakeTelegram([
      () => {
        throw new SendFailure(429, 30);
      },
    ]);

    await deliverDue(testDb, NOW, telegram.sender);
    const waiting = await testDb.notification.findUniqueOrThrow({ where: { dedupeKey: "k2" } });
    expect(waiting).toMatchObject({ sentAt: null, sendAt: new Date(NOW.getTime() + 30_000) });

    await deliverDue(testDb, new Date(NOW.getTime() + 29_000), telegram.sender);
    expect(telegram.calls()).toBe(1);

    await deliverDue(testDb, new Date(NOW.getTime() + 30_000), telegram.sender);
    expect(telegram.sent).toHaveLength(1);
    expect((await testDb.notification.findUniqueOrThrow({ where: { dedupeKey: "k2" } })).sentAt).not.toBeNull();
  });

  it("403: позначка і тиша", async () => {
    const { taras } = await couple();
    await notify(testDb, NOW, taras.id, "task.request", { text: "перша" }, "k3");
    const telegram = fakeTelegram([
      () => {
        throw new SendFailure(403);
      },
    ]);

    await deliverDue(testDb, NOW, telegram.sender);
    expect((await testDb.user.findUniqueOrThrow({ where: { id: taras.userId } })).botBlockedAt).toEqual(NOW);

    await notify(testDb, NOW, taras.id, "task.request", { text: "друга" }, "k4");
    await deliverDue(testDb, new Date(NOW.getTime() + 3_600_000), telegram.sender);
    expect(telegram.calls()).toBe(1);
    expect(await testDb.notification.count({ where: { sentAt: null } })).toBe(0);
  });

  // Справжня помилка: текст складали о 23:10, і зранку просьба на сьогодні казала «Коли: завтра».
  it("просьба о 23:10 приходить о 8:00 і каже правильний день", async () => {
    const { olya, taras } = await couple();
    const late = at("2026-12-15T23:10:00+02:00");
    await createTask(testDb, late, olya, { id: randomUUID(), title: "Купити хліб", dueDate: "2026-12-16", assigneeId: taras.id, reward: null });

    const telegram = fakeTelegram();
    await deliverDue(testDb, late, telegram.sender);
    await deliverDue(testDb, at("2026-12-16T07:59:00+02:00"), telegram.sender);
    expect(telegram.sent).toEqual([]);

    await deliverDue(testDb, at("2026-12-16T08:00:00+02:00"), telegram.sender);
    expect(telegram.sent).toHaveLength(1);
    expect(telegram.sent[0]).toMatchObject({ chatId: "1002", message: { text: "Оля просить: Купити хліб\nКоли: сьогодні" } });
  });
});
