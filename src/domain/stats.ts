import type { Plaid } from "@/generated/prisma/client";
import type { Db } from "@/server/db";
import { invalid, notFound } from "./errors";
import type { Member } from "./members";
import { HOUR_MS, localDate, monthName, monthStart, weekStart, zonedInstant } from "./time";

export const PERIODS = ["week", "month", "half", "year"] as const;
export type Period = (typeof PERIODS)[number];

export const METRICS = ["shop", "requests", "cooking", "plans"] as const;
export type Metric = (typeof METRICS)[number];

// Покупки однієї людини з паузами до години — один похід (4.9).
const TRIP_GAP_MS = HOUR_MS;

export interface StatsPerson {
  id: string;
  name: string;
  plaid: Plaid | null;
  isMe: boolean;
  total: number;
  counts: Record<Metric, number>;
}

export interface Stats {
  period: Period;
  title: string;
  total: number;
  people: StatsPerson[];
  prize: { text: string; times: number } | null;
}

export const isPeriod = (value: string | null): value is Period => PERIODS.includes(value as Period);

/**
 * Перший день періоду за днями халабуди. Тиждень із понеділка, місяць із першого числа.
 * Пів року й рік — цілі місяці разом із поточним: у грудні це липень–грудень і весь рік.
 */
function periodStart(period: Period, today: string): string {
  if (period === "week") return weekStart(today);
  if (period === "month") return monthStart(today);
  return monthStart(today, period === "half" ? 5 : 11);
}

function periodTitle(period: Period, today: string): string {
  if (period === "week") return "за цей тиждень";
  if (period === "month") return `за ${monthName(today)}`;
  return period === "half" ? "за пів року" : "за рік";
}

/**
 * «Хто скільки зробив» за період. Однакове для всіх мешканців, тож секретів тут бути не може:
 * сюрприз рахуємо лише тоді, коли він минув, а вішліст у статистику не потрапляє взагалі.
 * Хто вийшов, лишається, якщо щось зробив за цей період (4.1).
 */
export async function spaceStats(db: Db, now: Date, actor: Member, periodRaw: string | null): Promise<Stats> {
  if (!actor.space.statsEnabled) throw notFound();
  if (!isPeriod(periodRaw)) throw invalid();
  const period = periodRaw;
  const spaceId = actor.spaceId;
  const zone = actor.space.timezone;
  const today = localDate(now, zone);
  const from = zonedInstant(periodStart(period, today), "00:00", zone);
  const within = { gte: from, lte: now };

  const counts = new Map<string, Record<Metric, number>>();
  const add = (membershipId: string, metric: Metric) => {
    const row = counts.get(membershipId) ?? { shop: 0, requests: 0, cooking: 0, plans: 0 };
    row[metric] += 1;
    counts.set(membershipId, row);
  };

  // Беремо й годину до початку: покупка о 00:10 після покупки о 23:40 — той самий похід, що почався раніше.
  const bought = await db.shoppingItem.findMany({
    where: { spaceId, boughtById: { not: null }, boughtAt: { gte: new Date(from.getTime() - TRIP_GAP_MS), lte: now } },
    select: { boughtById: true, boughtAt: true },
    orderBy: { boughtAt: "asc" },
  });
  const lastBuy = new Map<string, number>();
  for (const item of bought) {
    const who = item.boughtById!;
    const at = item.boughtAt!.getTime();
    const previous = lastBuy.get(who);
    lastBuy.set(who, at);
    if (previous !== undefined && at - previous <= TRIP_GAP_MS) continue;
    // Похід належить періоду, у якому почався.
    if (at >= from.getTime()) add(who, "shop");
  }

  // Своя справа не просьба, а справа з черги рахується завжди, навіть коли черга дійшла до автора.
  const done = await db.task.findMany({
    where: { spaceId, status: "DONE", assigneeId: { not: null }, completedAt: within },
    select: { createdById: true, assigneeId: true, seriesId: true, reward: true, completedAt: true },
  });
  const helped = done.filter((t) => t.seriesId !== null || t.createdById !== t.assigneeId);
  for (const task of helped) add(task.assigneeId!, "requests");

  const cooked = await db.mealPlan.findMany({
    where: { spaceId, cookId: { not: null }, cookedAt: within },
    select: { cookId: true },
  });
  for (const plan of cooked) add(plan.cookId!, "cooking");

  // Сюрприз, що ще попереду, рахувати не можна: +1 автору видасть його тому, кому готують.
  const events = await db.event.findMany({
    where: { spaceId, createdAt: within, OR: [{ visibility: "FULL" }, { endsAt: { lte: now } }] },
    select: { createdById: true, _count: { select: { members: { where: { attends: true } } } } },
  });
  for (const event of events) if (event._count.members >= 2) add(event.createdById, "plans");

  const people = await db.membership.findMany({
    where: { spaceId, OR: [{ leftAt: null }, { id: { in: [...counts.keys()] } }] },
    include: { user: { select: { displayName: true } } },
    orderBy: { joinedAt: "asc" },
  });
  const rows = people.map((m) => {
    const row = counts.get(m.id) ?? { shop: 0, requests: 0, cooking: 0, plans: 0 };
    const total = row.shop + row.requests + row.cooking + row.plans;
    return { id: m.id, name: m.user.displayName, plaid: m.plaid, isMe: m.id === actor.id, total, counts: row };
  });

  return {
    period,
    title: periodTitle(period, today),
    total: rows.reduce((sum, p) => sum + p.total, 0),
    people: rows,
    prize: topPrize(helped),
  };
}

/**
 * Нагорода, яку за період отримували найчастіше. «Цьом» і «цьом » — та сама.
 * Нарівно — та, що була останньою: її краще памʼятають.
 */
function topPrize(tasks: { reward: string | null; completedAt: Date | null }[]): Stats["prize"] {
  const groups = new Map<string, { text: string; times: number; last: number }>();
  for (const task of tasks) {
    const text = task.reward?.trim();
    if (!text) continue;
    const key = text.toLocaleLowerCase("uk");
    const at = task.completedAt!.getTime();
    const group = groups.get(key) ?? { text, times: 0, last: 0 };
    group.times += 1;
    if (at >= group.last) Object.assign(group, { text, last: at });
    groups.set(key, group);
  }
  let best: { text: string; times: number; last: number } | null = null;
  for (const group of groups.values()) {
    if (!best || group.times > best.times || (group.times === best.times && group.last > best.last)) best = group;
  }
  return best && { text: best.text, times: best.times };
}

/** Тумблер у «Налаштуваннях»: вимкнули — статистики немає ні в кого (4.9). */
export async function setStatsEnabled(db: Db, _now: Date, actor: Member, enabled: boolean): Promise<{ statsEnabled: boolean }> {
  const space = await db.space.update({ where: { id: actor.spaceId }, data: { statsEnabled: enabled }, select: { statsEnabled: true } });
  return space;
}
