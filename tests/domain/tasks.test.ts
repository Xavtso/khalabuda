import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { TaskStatus } from "@/generated/prisma/client";
import type { Member } from "@/domain/members";
import { act, createTask, homeTasks, rewards, type TaskAction } from "@/domain/tasks";
import { resetDb, testDb } from "../helpers/db";
import { NOW, failure, household, member, minutes, person } from "../helpers/people";

beforeEach(resetDb);
afterAll(() => testDb.$disconnect());

/** Оля, Тарас і Соломія в одній халабуді. */
async function family() {
  const [olya, taras, solomiia] = [await person("Оля"), await person("Тарас"), await person("Соломія")];
  const space = await household(olya, [
    { ...taras, plaid: "BLUE" },
    { ...solomiia, plaid: "GREEN", role: "CHILD" },
  ]);
  return {
    olya: await member(olya.userId, space.id),
    taras: await member(taras.userId, space.id),
    solomiia: await member(solomiia.userId, space.id),
  };
}

/** Що людина бачить на «Домі»: розділ і стан кожної справи. */
async function sees(who: Member, at = NOW) {
  const home = await homeTasks(testDb, at, who);
  const short = (list: { title: string; status: TaskStatus }[]) => list.map((t) => `${t.title}: ${t.status}`);
  return { asks: short(home.asks), mine: short(home.mine), requests: short(home.requests), open: short(home.open) };
}

const nothing = { asks: [], mine: [], requests: [], open: [] };

/** Кому пішло останнє сповіщення і якого типу. */
async function lastNotice() {
  const n = await testDb.notification.findFirst({ orderBy: { sendAt: "desc" } });
  return n && { to: n.membershipId, type: n.type };
}

describe("T5. Просьба з торгом", () => {
  it("цьом → торг на два → згода → Зроблено → підтвердження → Отримав", async () => {
    const { olya, taras, solomiia } = await family();
    const id = randomUUID();

    await createTask(testDb, NOW, olya, { id, title: "Винести сміття", dueDate: "2026-12-15", assigneeId: taras.id, reward: "цьом" });
    expect(await sees(taras)).toEqual({ ...nothing, asks: ["Винести сміття: REQUESTED"] });
    expect(await sees(olya)).toEqual({ ...nothing, requests: ["Винести сміття: REQUESTED"] });
    expect(await sees(solomiia)).toEqual(nothing);
    expect(await lastNotice()).toEqual({ to: taras.id, type: "task.request" });

    await act(testDb, minutes(1), taras, id, "counter", { reward: "два цьоми", due: null });
    expect(await sees(olya, minutes(1))).toEqual({ ...nothing, asks: ["Винести сміття: COUNTERED"] });
    expect(await sees(taras, minutes(1))).toEqual({ ...nothing, mine: ["Винести сміття: COUNTERED"] });
    expect(await sees(solomiia, minutes(1))).toEqual(nothing);
    expect(await lastNotice()).toEqual({ to: olya.id, type: "task.counter" });

    await act(testDb, minutes(2), olya, id, "acceptTerms");
    expect(await sees(taras, minutes(2))).toEqual({ ...nothing, mine: ["Винести сміття: ACCEPTED"] });
    expect(await sees(olya, minutes(2))).toEqual({ ...nothing, requests: ["Винести сміття: ACCEPTED"] });
    expect(await lastNotice()).toEqual({ to: taras.id, type: "task.agreed" });

    await act(testDb, minutes(30), taras, id, "done");
    expect(await sees(olya, minutes(30))).toEqual({ ...nothing, asks: ["Винести сміття: SUBMITTED"] });
    expect(await sees(taras, minutes(30))).toEqual({ ...nothing, mine: ["Винести сміття: SUBMITTED"] });
    expect(await sees(solomiia, minutes(30))).toEqual(nothing);
    expect(await lastNotice()).toEqual({ to: olya.id, type: "task.confirm" });

    await act(testDb, minutes(31), olya, id, "confirm");
    expect(await sees(taras, minutes(31))).toEqual({ ...nothing, mine: ["Винести сміття: DONE"] });
    expect(await sees(olya, minutes(31))).toEqual(nothing);
    const owed = { taskId: id, title: "Винести сміття", reward: "два цьоми" };
    expect(await rewards(testDb, minutes(31), taras)).toMatchObject({ owedToMe: [{ ...owed, person: { name: "Оля" } }], iOwe: [] });
    expect(await rewards(testDb, minutes(31), olya)).toMatchObject({ owedToMe: [], iOwe: [{ ...owed, person: { name: "Тарас" } }] });
    expect(await rewards(testDb, minutes(31), solomiia)).toEqual({ owedToMe: [], iOwe: [] });

    await act(testDb, minutes(40), taras, id, "rewardGiven");
    expect(await rewards(testDb, minutes(40), taras)).toEqual({ owedToMe: [], iOwe: [] });
    expect(await rewards(testDb, minutes(40), olya)).toEqual({ owedToMe: [], iOwe: [] });

    const task = await testDb.task.findUniqueOrThrow({ where: { id } });
    expect(task).toMatchObject({ status: "DONE", reward: "два цьоми", counterReward: null });
  });
});

const STATES: TaskStatus[] = ["OPEN", "REQUESTED", "COUNTERED", "ACCEPTED", "DECLINED", "SUBMITTED", "DONE", "CANCELLED"];
type Role = "author" | "assignee" | "other";
const ROLES: Role[] = ["author", "assignee", "other"];

// Таблиця 4.2 як дані: дія → [стан, хто] → що вийде. Усе, чого тут немає, мусить дати 409.
const ALLOWED: Record<TaskAction, { from: TaskStatus; who: Role[]; to: TaskStatus }[]> = {
  take: [{ from: "OPEN", who: ["author", "assignee", "other"], to: "ACCEPTED" }],
  accept: [{ from: "REQUESTED", who: ["assignee"], to: "ACCEPTED" }],
  counter: [{ from: "REQUESTED", who: ["assignee"], to: "COUNTERED" }],
  acceptTerms: [{ from: "COUNTERED", who: ["author"], to: "ACCEPTED" }],
  propose: [{ from: "COUNTERED", who: ["author"], to: "REQUESTED" }],
  decline: [{ from: "REQUESTED", who: ["assignee"], to: "DECLINED" }],
  done: [{ from: "ACCEPTED", who: ["assignee"], to: "SUBMITTED" }],
  confirm: [{ from: "SUBMITTED", who: ["author"], to: "DONE" }],
  reject: [{ from: "SUBMITTED", who: ["author"], to: "ACCEPTED" }],
  cancel: (["OPEN", "REQUESTED", "COUNTERED", "ACCEPTED", "SUBMITTED"] as const).map((from) => ({ from, who: ["author"] as Role[], to: "CANCELLED" as const })),
  rewardGiven: [{ from: "DONE", who: ["author", "assignee"], to: "DONE" }],
};

const TERMS = { reward: "три цьоми", due: null };

describe("T6. Заборонені переходи", () => {
  for (const action of Object.keys(ALLOWED) as TaskAction[]) {
    it(`${action}: лише за таблицею 4.2`, async () => {
      const people = await family();
      const actorOf: Record<Role, Member> = { author: people.olya, assignee: people.taras, other: people.solomiia };
      const wrong: string[] = [];

      for (const state of STATES) {
        for (const role of ROLES) {
          const task = await testDb.task.create({
            data: {
              spaceId: people.olya.spaceId,
              createdById: people.olya.id,
              assigneeId: state === "OPEN" ? null : people.taras.id,
              title: `${action} ${state} ${role}`,
              status: state,
              reward: "цьом",
              counterReward: state === "COUNTERED" ? "два цьоми" : null,
              completedAt: state === "SUBMITTED" || state === "DONE" ? NOW : null,
            },
          });
          const allowed = ALLOWED[action].find((rule) => rule.from === state && rule.who.includes(role));
          const outcome = await act(testDb, minutes(1), actorOf[role], task.id, action, TERMS).then(
            () => "ok",
            (e: { code?: string }) => e.code ?? String(e),
          );
          const after = await testDb.task.findUniqueOrThrow({ where: { id: task.id } });

          if (allowed) {
            if (outcome !== "ok" || after.status !== allowed.to) wrong.push(`${state} × ${role}: ${outcome}, ${after.status}`);
          } else if (outcome !== "conflict" || JSON.stringify(after) !== JSON.stringify(task)) {
            wrong.push(`${state} × ${role}: мало бути 409 без змін, а вийшло ${outcome}, ${after.status}`);
          }
        }
      }
      expect(wrong).toEqual([]);
    });
  }

  it("подвійне «Підтвердити» не створює другої нагороди", async () => {
    const { olya, taras } = await family();
    const task = await testDb.task.create({
      data: { spaceId: olya.spaceId, createdById: olya.id, assigneeId: taras.id, title: "Помити вікна", status: "SUBMITTED", reward: "100 грн", completedAt: NOW },
    });

    const results = await Promise.allSettled([act(testDb, minutes(1), olya, task.id, "confirm"), act(testDb, minutes(1), olya, task.id, "confirm")]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await failure(Promise.reject((results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason))).toBe("conflict");
    expect((await rewards(testDb, minutes(1), taras)).owedToMe).toHaveLength(1);

    // «Отримав» двічі: другий раз нічого не дає.
    await act(testDb, minutes(2), taras, task.id, "rewardGiven");
    expect(await failure(act(testDb, minutes(3), taras, task.id, "rewardGiven"))).toBe("conflict");
  });
});
