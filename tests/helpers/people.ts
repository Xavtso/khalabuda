import { randomUUID } from "node:crypto";
import type { Plaid } from "@/generated/prisma/client";
import { findMembership } from "@/domain/members";
import { createSpace } from "@/domain/spaces";
import { testDb } from "./db";

export const NOW = new Date("2026-12-15T10:00:00+02:00");
export const minutes = (n: number) => new Date(NOW.getTime() + n * 60_000);

export async function person(name: string) {
  const user = await testDb.user.create({ data: { displayName: name } });
  return { userId: user.id, name };
}

/** Халабуда, де першим живе owner, а решта зайшли по черзі з хвилинним кроком. */
export async function household(owner: { userId: string }, others: { userId: string; plaid: Plaid; role?: "ADULT" | "CHILD" }[] = []) {
  const space = await createSpace(testDb, NOW, owner, { id: randomUUID(), name: "Халабуда", plaid: "RED" });
  for (const [i, other] of others.entries()) {
    await testDb.membership.create({
      data: { spaceId: space.id, userId: other.userId, plaid: other.plaid, role: other.role ?? "ADULT", joinedAt: minutes(i + 1) },
    });
  }
  return space;
}

export const member = (userId: string, spaceId: string) => findMembership(testDb, userId, spaceId);

export async function failure(promise: Promise<unknown>): Promise<string> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  if (!error) throw new Error("очікували помилку, а запит пройшов");
  return (error as { code?: string }).code ?? String(error);
}
