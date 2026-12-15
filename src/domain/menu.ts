import { randomInt } from "node:crypto";
import type { Meal, MealPlan, Prisma } from "@/generated/prisma/client";
import type { Db } from "@/server/db";
import { signedFileUrl } from "@/server/files";
import { conflict, invalid, isUniqueViolation, notFound } from "./errors";
import { isUuid, type Member } from "./members";
import { SOON_DAYS, daysLeft, isTracked, kindDays } from "./pantry";
import { DETAILS_MAX } from "./products/amount";
import { isMissing, withPantry } from "./recipes";
import { amountText, scaleAmount } from "./recipes/ingredients";
import { addProducts, pictureUrl, type Tx } from "./shopping";
import { dateFromDb, dateToDb, isDate, localDate, shiftDate, untilWeekday } from "./time";

// ---------- Меню (4.5): що їмо й хто готує на сьогодні й шість днів наперед ----------

export const MEALS = ["BREAKFAST", "LUNCH", "DINNER"] as const satisfies readonly Meal[];
const WEEK_DAYS = 7;
// TEXT у схемі є, але з екрана його не вибрати: страва або з рецептів, або замовлення, залишки чи «спитати всіх».
const KINDS = ["RECIPE", "ORDER", "LEFTOVERS", "ASK"] as const;
export type ChosenKind = (typeof KINDS)[number];

const isMeal = (value: string): value is Meal => (MEALS as readonly string[]).includes(value);

function checkMeal(meal: string): asserts meal is Meal {
  if (!isMeal(meal)) throw invalid();
}

const todayOf = (now: Date, actor: Member) => localDate(now, actor.space.timezone);
const weekOf = (today: string) => Array.from({ length: WEEK_DAYS }, (_, i) => shiftDate(today, i));
const lastDay = (today: string) => shiftDate(today, WEEK_DAYS - 1);

/** Меню міняють лише на сьогодні й шість днів наперед: минуле вже зʼїли, далі ніхто не планує. */
function checkDay(date: string, today: string) {
  if (!isDate(date) || date < today || date > lastDay(today)) throw invalid();
}

const inWeek = (today: string) => ({ gte: dateToDb(today), lte: dateToDb(lastDay(today)) });

// ---------- Що з рецептів можна приготувати ----------

export interface DishState {
  id: string;
  title: string;
  cover: string | null;
  /** Усе обовʼязкове вдома (T17). */
  haveAll: boolean;
  /** Скільки бракує й ще не чекає в покупках. */
  missing: number;
  /** Чого бракує, але воно вже в покупках. */
  listed: string[];
  /** «сир краще зʼїсти до четверга»: продукт страви, якому лишилось до трьох днів. */
  soon: { text: string; left: number } | null;
}

function soonText(name: string, left: number, today: string): string {
  const when = left === 0 ? "сьогодні" : left === 1 ? "до завтра" : untilWeekday(shiftDate(today, left));
  return `${name.toLocaleLowerCase("uk")} краще зʼїсти ${when}`;
}

async function dishStates(db: Db | Tx, now: Date, actor: Member, today: string): Promise<Map<string, DishState>> {
  const [recipes, days, listedRows] = await Promise.all([
    db.recipe.findMany({ where: { spaceId: actor.spaceId, archivedAt: null }, include: withPantry, orderBy: { createdAt: "asc" } }),
    kindDays(db, actor.spaceId),
    db.shoppingItem.findMany({ where: { spaceId: actor.spaceId, boughtAt: null }, select: { productId: true } }),
  ]);
  const listed = new Set(listedRows.map((row) => row.productId));
  const states = new Map<string, DishState>();
  for (const recipe of recipes) {
    const missing = recipe.ingredients.filter(isMissing);
    const soonest = recipe.ingredients
      .flatMap((row) => {
        const stock = row.product.pantry;
        if (!stock || stock.level === "OUT") return [];
        const left = daysLeft(
          { place: stock.place, acquiredAt: dateFromDb(stock.acquiredAt), eatDays: stock.eatDays },
          isTracked(row.product.kind) ? days[row.product.kind] : null,
          today,
        );
        // Прострочене не тягне страву вперед: його спершу треба перевірити, а не планувати.
        return left !== null && left >= 0 && left <= SOON_DAYS ? [{ name: row.product.name, left }] : [];
      })
      .sort((a, b) => a.left - b.left)[0];
    states.set(recipe.id, {
      id: recipe.id,
      title: recipe.title,
      cover: recipe.coverKey ? signedFileUrl(recipe.coverKey, now) : null,
      haveAll: missing.length === 0,
      missing: missing.filter((row) => !listed.has(row.productId)).length,
      listed: missing.filter((row) => listed.has(row.productId)).map((row) => row.product.name),
      soon: soonest ? { left: soonest.left, text: soonText(soonest.name, soonest.left, today) } : null,
    });
  }
  return states;
}

/** Порядок «Заповнити» і списку страв: спершу те, що можна приготувати, і серед нього те, що скоро зіпсується. */
function byUrgency(a: DishState, b: DishState): number {
  return (
    Number(b.haveAll) - Number(a.haveAll) ||
    (a.soon?.left ?? Infinity) - (b.soon?.left ?? Infinity) ||
    a.missing - b.missing ||
    a.title.localeCompare(b.title, "uk")
  );
}

/** Страви для «Вибрати страву». */
export async function menuOptions(db: Db, now: Date, actor: Member) {
  const states = await dishStates(db, now, actor, todayOf(now, actor));
  return [...states.values()].sort(byUrgency);
}

// ---------- Що в меню ----------

type PlanRow = MealPlan & { recipe: { id: string; title: string; coverKey: string | null } | null };

function planView(plan: PlanRow, states: Map<string, DishState>, now: Date) {
  const state = plan.recipeId ? states.get(plan.recipeId) : undefined;
  // Рецепт сховали після того, як поставили в меню: назва лишається, а про запаси вже нічого не кажемо.
  const dish = plan.recipe
    ? (state ?? { id: plan.recipe.id, title: plan.recipe.title, cover: plan.recipe.coverKey ? signedFileUrl(plan.recipe.coverKey, now) : null, haveAll: true, missing: 0, listed: [], soon: null })
    : null;
  return {
    id: plan.id,
    date: dateFromDb(plan.date),
    meal: plan.meal,
    kind: plan.kind,
    dish,
    cookId: plan.cookId,
    cooked: plan.cookedAt !== null,
  };
}

const planInclude = { recipe: { select: { id: true, title: true, coverKey: true } } } as const;

/** Прийоми їжі, які ще не вирішені: без запису або «спитати всіх». */
const undecided = (plans: { meal: Meal; kind: string }[]) => MEALS.filter((meal) => !plans.some((p) => p.meal === meal && p.kind !== "ASK"));

/**
 * «Кухня → Меню»: сьогоднішні прийоми їжі з тим, хто що хоче, вечері на наступні дні
 * і картка «Що хочеш завтра?».
 */
export async function menuDay(db: Db, now: Date, actor: Member) {
  const today = todayOf(now, actor);
  const tomorrow = shiftDate(today, 1);
  const [states, plans, wishes] = await Promise.all([
    dishStates(db, now, actor, today),
    db.mealPlan.findMany({ where: { spaceId: actor.spaceId, date: inWeek(today) }, include: planInclude }),
    db.mealWish.findMany({
      where: { spaceId: actor.spaceId, date: { in: [dateToDb(today), dateToDb(tomorrow)] }, membership: { leftAt: null } },
      orderBy: { id: "asc" },
    }),
  ]);
  const planAt = (date: string, meal: Meal) => plans.find((p) => dateFromDb(p.date) === date && p.meal === meal) ?? null;

  const meals = MEALS.map((meal) => {
    const plan = planAt(today, meal);
    const wished = wishes.filter((w) => dateFromDb(w.date) === today && w.meal === meal && w.recipeId && states.has(w.recipeId));
    // Порядок побажань не міняється від вибору: плитка не стрибає під пальцем. Вибрана не з побажань — у кінці.
    const ids = new Set<string>(wished.map((w) => w.recipeId!));
    if (wished.length && plan?.recipeId && states.has(plan.recipeId)) ids.add(plan.recipeId);
    return {
      meal,
      plan: plan ? planView(plan, states, now) : null,
      // Хто що хоче: страви з побажань, разом із уже вибраною, щоб її було видно серед них.
      choices: [...ids].map((id) => ({ ...states.get(id)!, people: wished.filter((w) => w.recipeId === id).map((w) => w.membershipId) })),
    };
  });

  const tomorrowPlans = plans.filter((p) => dateFromDb(p.date) === tomorrow);
  return {
    today,
    meals,
    // Вечері наступних днів: смужка «Тиждень».
    week: weekOf(today)
      .slice(1)
      .map((date) => {
        const plan = planAt(date, "DINNER");
        return { date, plan: plan ? planView(plan, states, now) : null };
      }),
    ask: {
      date: tomorrow,
      show: states.size > 0 && undecided(tomorrowPlans).length > 0,
      people: [...new Set(wishes.filter((w) => dateFromDb(w.date) === tomorrow).map((w) => w.membershipId))],
    },
  };
}

/** «Меню на тиждень» для одного прийому їжі і що докупити до всього тижня. */
export async function menuWeek(db: Db, now: Date, actor: Member, meal: string) {
  checkMeal(meal);
  const today = todayOf(now, actor);
  const [states, plans, wishes, need] = await Promise.all([
    dishStates(db, now, actor, today),
    db.mealPlan.findMany({ where: { spaceId: actor.spaceId, date: inWeek(today), meal }, include: planInclude }),
    db.mealWish.findMany({ where: { spaceId: actor.spaceId, date: inWeek(today), meal, membership: { leftAt: null } }, orderBy: { id: "asc" } }),
    weekNeedsView(db, now, actor, today),
  ]);
  return {
    today,
    days: weekOf(today).map((date) => {
      const plan = plans.find((p) => dateFromDb(p.date) === date);
      const wished = plan ? [] : [...new Set(wishes.filter((w) => dateFromDb(w.date) === date && w.recipeId && states.has(w.recipeId)).map((w) => w.recipeId!))];
      return {
        date,
        plan: plan ? planView(plan, states, now) : null,
        // «Паста чи деруни?»: страви ще не вибрали, але рідні вже сказали, чого хочуть.
        wishes: wished.map((id) => ({ title: states.get(id)!.title, cover: states.get(id)!.cover })),
      };
    }),
    need,
  };
}

// ---------- Змінити меню ----------

export interface PlanInput {
  date: string;
  meal: string;
  kind: ChosenKind;
  recipeId: string | null;
}

const slot = (spaceId: string, date: string, meal: Meal) => ({ spaceId_date_meal: { spaceId, date: dateToDb(date), meal } });

/** «Вибрати страву» або «Замовимо», «Залишки», «Спитати всіх». */
export async function setPlan(db: Db, now: Date, actor: Member, input: PlanInput) {
  checkDay(input.date, todayOf(now, actor));
  checkMeal(input.meal);
  if (!(KINDS as readonly string[]).includes(input.kind)) throw invalid();
  const meal = input.meal;
  const recipeId = input.kind === "RECIPE" ? input.recipeId : null;
  if (input.kind === "RECIPE") {
    if (!recipeId || !isUuid(recipeId)) throw invalid();
    const recipe = await db.recipe.findFirst({ where: { id: recipeId, spaceId: actor.spaceId, archivedAt: null }, select: { id: true } });
    if (!recipe) throw invalid();
  }
  return db.$transaction(async (tx) => {
    const where = slot(actor.spaceId, input.date, meal);
    const before = await tx.mealPlan.findUnique({ where });
    // Поміняли одну страву на іншу — кухар той самий. Замовлення й залишки нікого до плити не ставлять.
    const keepCook = input.kind === "RECIPE" && before?.kind === "RECIPE";
    const same = before?.kind === input.kind && before.recipeId === recipeId;
    const data = {
      kind: input.kind,
      recipeId,
      text: null,
      cookId: keepCook ? before.cookId : null,
      chosenBy: keepCook ? before.chosenBy : null,
      cookedAt: same ? before.cookedAt : null,
    };
    await tx.mealPlan.upsert({ where, create: { spaceId: actor.spaceId, date: dateToDb(input.date), meal, ...data }, update: data });
  });
}

/** «Прибрати». */
export async function clearPlan(db: Db, now: Date, actor: Member, date: string, meal: string) {
  checkDay(date, todayOf(now, actor));
  checkMeal(meal);
  await db.mealPlan.deleteMany({ where: { spaceId: actor.spaceId, date: dateToDb(date), meal } });
}

/** «Хто готує», «Я готую». via REQUEST — кухар погодився через просьбу. */
export async function setCook(db: Db, now: Date, actor: Member, input: { date: string; meal: string; cookId: string | null; via?: "REQUEST" }) {
  checkDay(input.date, todayOf(now, actor));
  checkMeal(input.meal);
  const { cookId } = input;
  if (cookId !== null) {
    if (!isUuid(cookId)) throw invalid();
    const cook = await db.membership.findFirst({ where: { id: cookId, spaceId: actor.spaceId, leftAt: null }, select: { id: true } });
    if (!cook) throw invalid();
  }
  const where = slot(actor.spaceId, input.date, input.meal);
  const plan = await db.mealPlan.findUnique({ where });
  // Кухаря ставлять до страви: на замовлення чи залишки готувати нікому.
  if (!plan || plan.kind !== "RECIPE") throw invalid();
  const chosenBy = cookId === null ? null : input.via === "REQUEST" ? "REQUEST" : cookId === actor.id ? "VOLUNTEER" : null;
  await db.mealPlan.update({ where, data: { cookId, chosenBy } });
}

/** «Перенести на»: два дні міняються місцями разом із кухарями. */
export async function movePlan(db: Db, now: Date, actor: Member, input: { date: string; meal: string; to: string }) {
  const today = todayOf(now, actor);
  checkDay(input.date, today);
  checkDay(input.to, today);
  checkMeal(input.meal);
  if (input.date === input.to) return;
  const meal = input.meal;
  await db.$transaction(async (tx) => {
    const from = await tx.mealPlan.findUnique({ where: slot(actor.spaceId, input.date, meal) });
    if (!from) throw notFound();
    const there = await tx.mealPlan.findUnique({ where: slot(actor.spaceId, input.to, meal) });
    // Унікальний ключ — день і прийом їжі, тож обмін — це видалити обидва й записати навхрест.
    await tx.mealPlan.deleteMany({ where: { id: { in: [from.id, ...(there ? [there.id] : [])] } } });
    await tx.mealPlan.create({ data: { ...from, date: dateToDb(input.to) } });
    if (there) await tx.mealPlan.create({ data: { ...there, date: dateToDb(input.date) } });
  });
}

// ---------- «Заповнити» (T21) ----------

export interface Filled {
  id: string;
  recipeId: string;
}

/**
 * Порожні дні одного прийому їжі — стравами, для яких усе є, без повторів за тиждень,
 * першими ті, де щось скоро зіпсується. Жодної випадковості: той самий стан дає те саме меню.
 * Дні, де рідні вже кажуть, чого хочуть, не чіпаємо: там вирішують вони.
 */
export async function fillWeek(db: Db, now: Date, actor: Member, meal: string) {
  checkMeal(meal);
  const today = todayOf(now, actor);
  return db.$transaction(async (tx) => {
    const states = await dishStates(tx, now, actor, today);
    const plans = await tx.mealPlan.findMany({ where: { spaceId: actor.spaceId, date: inWeek(today), meal } });
    const wishes = await tx.mealWish.findMany({ where: { spaceId: actor.spaceId, date: inWeek(today), meal, membership: { leftAt: null } } });
    const busy = new Set([...plans, ...wishes].map((row) => dateFromDb(row.date)));
    const gaps = weekOf(today).filter((date) => !busy.has(date));
    const used = new Set(plans.map((p) => p.recipeId));
    const dishes = [...states.values()].filter((dish) => dish.haveAll && !used.has(dish.id)).sort(byUrgency);
    const rows = gaps.slice(0, dishes.length).map((date, i) => ({
      spaceId: actor.spaceId,
      date: dateToDb(date),
      meal,
      kind: "RECIPE" as const,
      recipeId: dishes[i].id,
    }));
    // Хтось заповнив той самий день одночасно — його вибір лишається.
    const created = rows.length ? await tx.mealPlan.createManyAndReturn({ data: rows, skipDuplicates: true }) : [];
    return { filled: created.map((p): Filled => ({ id: p.id, recipeId: p.recipeId! })), empty: gaps.length - created.length };
  });
}

/** «Повернути» після «Заповнити»: прибирає лише те, що заповнили й відтоді ніхто не міняв. */
export async function undoFill(db: Db, _now: Date, actor: Member, filled: Filled[]) {
  if (filled.length > WEEK_DAYS || filled.some((f) => !isUuid(f.id) || !isUuid(f.recipeId))) throw invalid();
  if (filled.length === 0) return;
  await db.mealPlan.deleteMany({
    where: {
      spaceId: actor.spaceId,
      cookId: null,
      cookedAt: null,
      kind: "RECIPE",
      OR: filled.map((f) => ({ id: f.id, recipeId: f.recipeId })),
    },
  });
}

// ---------- «Докупити на тиждень» (T20) ----------

export interface NeedRow {
  productId: string;
  name: string;
  picture: string | null;
  amount: number | null;
  unit: string | null;
  uses: { recipeId: string; title: string; date: string }[];
}

const round = (value: number) => Math.round(value * 100) / 100;

/**
 * Чого бракує до страв меню на сьогодні й шість днів наперед. Лише страви з рецептів, ще не зготовані;
 * лише те, чого немає вдома і в покупках. Однаковий продукт в однакових одиницях додаємо, у різних — окремо.
 */
async function weekNeeds(db: Db | Tx, _now: Date, actor: Member, today: string): Promise<NeedRow[]> {
  const [plans, listedRows] = await Promise.all([
    db.mealPlan.findMany({
      where: { spaceId: actor.spaceId, date: inWeek(today), kind: "RECIPE", cookedAt: null, recipe: { archivedAt: null } },
      include: { recipe: { include: withPantry } },
      orderBy: [{ date: "asc" }, { meal: "asc" }],
    }),
    db.shoppingItem.findMany({ where: { spaceId: actor.spaceId, boughtAt: null }, select: { productId: true } }),
  ]);
  const listed = new Set(listedRows.map((row) => row.productId));
  const rows = new Map<string, NeedRow>();
  for (const plan of plans) {
    const recipe = plan.recipe;
    if (!recipe) continue;
    const from = recipe.servings ?? 1;
    const to = plan.servings ?? from;
    for (const row of recipe.ingredients) {
      if (!isMissing(row) || listed.has(row.productId)) continue;
      const amount = row.amount === null ? null : scaleAmount(Number(row.amount), row.unit, from, to);
      const use = { recipeId: recipe.id, title: recipe.title, date: dateFromDb(plan.date) };
      const key = `${row.productId}|${row.unit ?? ""}`;
      const known = rows.get(key);
      if (!known) {
        rows.set(key, { productId: row.productId, name: row.product.name, picture: row.product.picture, amount, unit: row.unit, uses: [use] });
      } else {
        known.amount = known.amount === null || amount === null ? (known.amount ?? amount) : round(known.amount + amount);
        known.uses.push(use);
      }
    }
  }
  return [...rows.values()];
}

/** Для екрана: з підписаними картинками. */
async function weekNeedsView(db: Db, now: Date, actor: Member, today: string) {
  const rows = await weekNeeds(db, now, actor, today);
  return rows.map((row) => ({ ...row, picture: pictureUrl(row.picture, now) }));
}

/** «2 шт, 100 г, до меню»: в одному рядку покупок усе, що треба цього продукту. */
function weekDetails(group: NeedRow[]): { details: string; recipeId: string | null } {
  const amounts = group.map((row) => amountText(row.amount, row.unit)).filter(Boolean);
  const recipes = [...new Map(group.flatMap((row) => row.uses).map((use) => [use.recipeId, use.title])).entries()];
  const purpose = recipes.length === 1 ? `до «${recipes[0][1]}»` : "до меню";
  const text = [...amounts, purpose].join(", ");
  return {
    details: text.length <= DETAILS_MAX ? text : text.slice(0, DETAILS_MAX - 1) + "…",
    recipeId: recipes.length === 1 ? recipes[0][0] : null,
  };
}

/** «Додати в покупки»: вибрані рядки. Те, що вже в списку, і подвійне натискання нічого не дублюють. */
export async function buyWeek(db: Db, now: Date, actor: Member, productIds: string[]) {
  if (productIds.length > 200 || productIds.some((id) => !isUuid(id))) throw invalid();
  const today = todayOf(now, actor);
  return db.$transaction(async (tx) => {
    const wanted = new Set(productIds);
    const groups = new Map<string, NeedRow[]>();
    for (const row of await weekNeeds(tx, now, actor, today)) {
      if (wanted.has(row.productId)) groups.set(row.productId, [...(groups.get(row.productId) ?? []), row]);
    }
    const added = await addProducts(
      tx,
      actor,
      [...groups.entries()].map(([productId, group]) => ({ productId, ...weekDetails(group) })),
    );
    return { added: added.length };
  });
}

// ---------- «Що хочеш завтра?» ----------

/** Вибір людини на прийом їжі: рецепт, «any» — «Байдуже», null — ще не вибрала. */
export type WishChoice = string | "any" | null;

/** date null — завтра: з цим питанням приходить вечірнє зведення. */
export async function mealAsk(db: Db, now: Date, actor: Member, day: string | null) {
  const today = todayOf(now, actor);
  const date = day ?? shiftDate(today, 1);
  checkDay(date, today);
  const [states, wishes, history] = await Promise.all([
    dishStates(db, now, actor, today),
    db.mealWish.findMany({ where: { spaceId: actor.spaceId, date: dateToDb(date), membership: { leftAt: null } }, orderBy: { id: "asc" } }),
    db.mealPlan.groupBy({ by: ["meal", "recipeId"], where: { spaceId: actor.spaceId, kind: "RECIPE", recipeId: { not: null } }, _count: { _all: true } }),
  ]);
  return {
    date,
    meals: MEALS.map((meal) => {
      const here = wishes.filter((w) => w.meal === meal);
      const mine = here.find((w) => w.membershipId === actor.id);
      const times = new Map(history.filter((h) => h.meal === meal).map((h) => [h.recipeId, h._count._all]));
      const options = [...states.values()]
        .map((dish) => ({
          id: dish.id,
          title: dish.title,
          cover: dish.cover,
          people: here.filter((w) => w.membershipId !== actor.id && w.recipeId === dish.id).map((w) => w.membershipId),
        }))
        // Спершу те, що вже хочуть інші, потім те, що на цей прийом їжі готували найчастіше.
        .sort((a, b) => b.people.length - a.people.length || (times.get(b.id) ?? 0) - (times.get(a.id) ?? 0));
      return { meal, mine: (mine ? (mine.recipeId ?? "any") : null) as WishChoice, options };
    }),
  };
}

/** «Готово»: свої побажання на день. null прибирає побажання. */
export async function setWishes(db: Db, now: Date, actor: Member, date: string, choices: { meal: string; choice: WishChoice }[]) {
  checkDay(date, todayOf(now, actor));
  if (choices.length > MEALS.length) throw invalid();
  const ids = new Set<string>();
  for (const { meal, choice } of choices) {
    checkMeal(meal);
    if (choice !== null && choice !== "any") {
      if (!isUuid(choice)) throw invalid();
      ids.add(choice);
    }
  }
  if (new Set(choices.map((c) => c.meal)).size !== choices.length) throw invalid();
  const found = await db.recipe.count({ where: { id: { in: [...ids] }, spaceId: actor.spaceId, archivedAt: null } });
  if (found !== ids.size) throw invalid();
  await db.$transaction(async (tx) => {
    for (const { meal, choice } of choices as { meal: Meal; choice: WishChoice }[]) {
      const key = { membershipId: actor.id, date: dateToDb(date), meal };
      if (choice === null) {
        await tx.mealWish.deleteMany({ where: key });
        continue;
      }
      const recipeId = choice === "any" ? null : choice;
      await tx.mealWish.upsert({
        where: { membershipId_date_meal: key },
        create: { ...key, spaceId: actor.spaceId, recipeId },
        update: { recipeId, text: null },
      });
    }
  });
}

/**
 * Питати у вечірньому зведенні «Що їсти завтра»: є з чого вибирати, щось на завтра ще не вирішене,
 * і людина ще не сказала, чого хоче, на кожен такий прийом їжі.
 */
export async function shouldAskMeals(db: Db, member: { id: string; spaceId: string; askMeals: boolean }, date: string): Promise<boolean> {
  if (!member.askMeals) return false;
  const [recipes, plans, mine] = await Promise.all([
    db.recipe.count({ where: { spaceId: member.spaceId, archivedAt: null } }),
    db.mealPlan.findMany({ where: { spaceId: member.spaceId, date: dateToDb(date) }, select: { meal: true, kind: true } }),
    db.mealWish.findMany({ where: { membershipId: member.id, date: dateToDb(date) }, select: { meal: true } }),
  ]);
  if (recipes === 0) return false;
  return undecided(plans).some((meal) => !mine.some((w) => w.meal === meal));
}

// ---------- Колесо (T22) ----------

/** Випадковість підміняють лише тести; переможця завжди обирає сервер. */
export type Pick = (choices: number) => number;

export interface SpinInput {
  date: string;
  meal: string;
  /** Номер обертання для цього прийому їжі: «Перекрутити» — наступний. */
  attempt: number;
  participantIds: string[];
  includeOrder: boolean;
}

type SpinRow = Prisma.WheelSpinGetPayload<object>;
const spinView = (spin: SpinRow) => ({
  attempt: spin.attempt,
  /** null — випало «замовляємо». */
  winnerId: spin.winnerId,
  participantIds: spin.participantIds,
  includeOrder: spin.includeOrderIn,
});

export async function wheelState(db: Db, now: Date, actor: Member, date: string, meal: string) {
  checkDay(date, todayOf(now, actor));
  checkMeal(meal);
  const latest = await db.wheelSpin.findFirst({ where: { spaceId: actor.spaceId, date: dateToDb(date), meal }, orderBy: { attempt: "desc" } });
  return { latest: latest ? spinView(latest) : null };
}

/** Хто готує: на кухаря ставимо переможця, а на «замовляємо» — замовлення замість страви. */
async function applyWinner(tx: Tx, actor: Member, date: string, meal: Meal, winnerId: string | null) {
  const where = slot(actor.spaceId, date, meal);
  const create = { spaceId: actor.spaceId, date: dateToDb(date), meal, chosenBy: "WHEEL" as const };
  if (winnerId === null) {
    const data = { kind: "ORDER" as const, recipeId: null, text: null, cookId: null, chosenBy: "WHEEL" as const, cookedAt: null };
    await tx.mealPlan.upsert({ where, create: { ...create, ...data }, update: data });
    return;
  }
  const plan = await tx.mealPlan.findUnique({ where });
  if (plan?.kind === "RECIPE") {
    await tx.mealPlan.update({ where, data: { cookId: winnerId, chosenBy: "WHEEL" } });
    return;
  }
  // Було «замовляємо» чи залишки, а тепер хтось готує: страву ще треба вибрати.
  const data = { kind: "RECIPE" as const, recipeId: null, text: null, cookId: winnerId, chosenBy: "WHEEL" as const, cookedAt: null };
  await tx.mealPlan.upsert({ where, create: { ...create, ...data }, update: data });
}

/**
 * «Крутити». Переможця обирає сервер і записує до анімації. Два одночасні натискання
 * з тим самим номером обертання отримують один результат: другий запис упирається в унікальний ключ.
 */
export async function spinWheel(db: Db, now: Date, actor: Member, input: SpinInput, pick: Pick = randomInt) {
  checkDay(input.date, todayOf(now, actor));
  checkMeal(input.meal);
  const meal = input.meal;
  if (!Number.isInteger(input.attempt) || input.attempt < 1 || input.attempt > 1000) throw invalid();
  const ids = input.participantIds;
  if (ids.length > 6 || ids.some((id) => !isUuid(id)) || new Set(ids).size !== ids.length) throw invalid();
  if (ids.length + (input.includeOrder ? 1 : 0) < 2) throw invalid();
  const members = await db.membership.count({ where: { id: { in: ids }, spaceId: actor.spaceId, leftAt: null } });
  if (members !== ids.length) throw invalid();

  const key = { spaceId_date_meal_attempt: { spaceId: actor.spaceId, date: dateToDb(input.date), meal, attempt: input.attempt } };
  const same = await db.wheelSpin.findUnique({ where: key });
  if (same) return spinView(same);
  const latest = await db.wheelSpin.findFirst({ where: { spaceId: actor.spaceId, date: dateToDb(input.date), meal }, orderBy: { attempt: "desc" }, select: { attempt: true } });
  // Екран застарів: хтось уже перекрутив. Нехай перечитає й побачить новий результат.
  if (input.attempt !== (latest?.attempt ?? 0) + 1) throw conflict();

  const choices: (string | null)[] = [...ids, ...(input.includeOrder ? [null] : [])];
  const winnerId = choices[pick(choices.length)];
  try {
    const spin = await db.$transaction(async (tx) => {
      const created = await tx.wheelSpin.create({
        data: {
          spaceId: actor.spaceId,
          date: dateToDb(input.date),
          meal,
          attempt: input.attempt,
          spunById: actor.id,
          participantIds: ids,
          includeOrderIn: input.includeOrder,
          winnerId,
        },
      });
      await applyWinner(tx, actor, input.date, meal, winnerId);
      return created;
    });
    return spinView(spin);
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    return spinView(await db.wheelSpin.findUniqueOrThrow({ where: key }));
  }
}
