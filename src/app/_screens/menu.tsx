"use client";

import { BowlFood, CaretRight, ChatCircleDots, CheckCircle, CookingPot, Moped, Plus, Shuffle } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { ActionSheet } from "@/ui/action-sheet";
import { Avatar } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Skeleton } from "@/ui/skeleton";
import { TabBar } from "@/ui/tabs";
import { api } from "../_client/api";
import {
  useHomeTasks,
  useMenu,
  useMenuOptions,
  useSpace,
  type DishState,
  type Meal,
  type MenuDay,
  type PlanKind,
  type PlanView,
  type SpaceView,
} from "../_client/data";
import {
  KIND_ROWS,
  MEAL_NAMES,
  TONE_CLASS,
  dayNumber,
  dishNote,
  weekdayShort,
} from "../_client/kitchen-text";
import { byGender } from "../_client/people";
import { TaskForm } from "./task-form";

type Members = SpaceView["members"];
type ChosenKind = Exclude<PlanKind, "TEXT">;

// ---------- Спільне для «Кухні» і «Меню на тиждень» ----------

const KIND_ICONS: Partial<Record<PlanKind, typeof Moped>> = { ORDER: Moped, LEFTOVERS: BowlFood, ASK: ChatCircleDots };

/** Фото страви, а без нього — іконка на сірому: каструля, мопед замовлення, миска залишків. */
export function DishImage({
  cover,
  kind = "RECIPE",
  className,
  icon = 30,
  quiet = false,
}: {
  cover: string | null;
  kind?: PlanKind;
  className: string;
  icon?: number;
  /** Сіра іконка, як у смужці «Тиждень». */
  quiet?: boolean;
}) {
  if (cover) {
    // eslint-disable-next-line @next/next/no-img-element -- підписане посилання на своє фото, next/image його не оптимізує
    return <img src={cover} alt="" className={`block flex-none bg-fill object-cover ${className}`} />;
  }
  const Icon = KIND_ICONS[kind] ?? CookingPot;
  return (
    <span aria-hidden="true" className={`flex flex-none items-center justify-center bg-fill ${kind === "RECIPE" ? "text-faint" : quiet ? "text-muted" : "text-ink"} ${className}`}>
      <Icon size={icon} />
    </span>
  );
}

/** Назва дня без страви: «Замовляємо», «Залишки», «Спитати всіх». */
export function planTitle(plan: PlanView): string {
  return plan.dish?.title ?? KIND_ROWS[plan.kind]?.title ?? "";
}

/** Запити меню. Після кожного оновлюємо все меню: день, тиждень і колесо бачать ту саму зміну. */
export function useMenuActions(spaceId: string) {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: [spaceId, "menu"] });
  const send = (path: string, method: string, body?: unknown) =>
    api(`/spaces/${spaceId}/menu/${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  return {
    choose: useMutation({
      mutationFn: (input: { date: string; meal: Meal; kind: ChosenKind; recipeId: string | null }) => send("plan", "PUT", input),
      onSettled: refresh,
    }),
    clear: useMutation({
      mutationFn: ({ date, meal }: { date: string; meal: Meal }) => send(`plan?date=${date}&meal=${meal}`, "DELETE"),
      onSettled: refresh,
    }),
    cook: useMutation({
      mutationFn: (input: { date: string; meal: Meal; cookId: string | null; via?: "REQUEST" }) => send("plan/cook", "PUT", input),
      onSettled: refresh,
    }),
    move: useMutation({
      mutationFn: (input: { date: string; meal: Meal; to: string }) => send("plan/move", "POST", input),
      onSettled: refresh,
    }),
  };
}

const firstName = (members: Members, id: string | null) => members.find((m) => m.id === id);

function CookAvatar({ members, cookId, size }: { members: Members; cookId: string | null; size: number }) {
  const cook = firstName(members, cookId);
  return cook ? <Avatar plaid={cook.plaid} name={cook.displayName} size={size} /> : null;
}

/**
 * «Четвер, вечеря»: страва зі списку або замовлення, залишки, «спитати всіх»; хто готує; перенести чи прибрати.
 * Те саме і з «Меню на тиждень», і з порожнього прийому їжі на «Кухні».
 */
export function PickSheet({
  spaceId,
  date,
  meal,
  title,
  plan,
  members,
  days,
  onMove,
  onClose,
}: {
  spaceId: string;
  date: string;
  meal: Meal;
  title: string;
  plan: PlanView | null;
  members: Members;
  /** Дні, куди можна перенести; без них «Перенести на» не показуємо. */
  days?: string[];
  onMove?: (to: string) => void;
  onClose: () => void;
}) {
  const options = useMenuOptions(spaceId);
  const actions = useMenuActions(spaceId);
  const busy = actions.choose.isPending || actions.clear.isPending || actions.move.isPending;
  const canCook = plan?.kind === "RECIPE";

  const pick = (kind: ChosenKind, recipeId: string | null = null) => {
    if (busy) return;
    actions.choose.mutate({ date, meal, kind, recipeId });
  };

  return (
    <ActionSheet title={title} onClose={onClose} plain>
      <div className="flex min-h-[62px] flex-none items-center rounded-[22px] bg-surface pr-2.5 pl-4">
        <span className="min-w-0 flex-1 truncate">Хто готує</span>
        {members.map((m) => {
          const on = plan?.cookId === m.id;
          return (
            <button
              key={m.id}
              type="button"
              aria-label={m.displayName}
              aria-pressed={on}
              disabled={!canCook || actions.cook.isPending}
              onClick={() => actions.cook.mutate({ date, meal, cookId: on ? null : m.id })}
              className="flex size-[46px] flex-none cursor-pointer items-center justify-center border-0 bg-transparent p-0 disabled:cursor-default"
              style={{ opacity: canCook ? 1 : 0.4 }}
            >
              <span className="flex rounded-full" style={{ boxShadow: `0 0 0 2px var(--surface), 0 0 0 4px ${on ? "var(--ink)" : "transparent"}` }}>
                <Avatar plaid={m.plaid} name={m.displayName} size={36} />
              </span>
            </button>
          );
        })}
        <Link
          href={`/kitchen/wheel?date=${date}&meal=${meal}`}
          aria-label="Крутити колесо"
          className="ml-1.5 flex size-11 flex-none items-center justify-center rounded-full bg-fill text-ink"
        >
          <Shuffle size={22} aria-hidden="true" />
        </Link>
      </div>

      {!options.data ? (
        <Skeleton className="h-[200px] rounded-[22px]" />
      ) : options.data.length > 0 ? (
        <ul className="m-0 flex-none list-none overflow-hidden rounded-[22px] bg-surface p-0">
          {options.data.map((dish) => {
            const on = plan?.kind === "RECIPE" && plan.dish?.id === dish.id;
            const note = dish.soon ? { text: dish.soon.text, tone: "miss" as const } : dishNote(dish);
            return (
              <li key={dish.id} className="shadow-[0_1px_0_var(--line)]">
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => pick("RECIPE", dish.id)}
                  className="box-border flex min-h-[66px] w-full cursor-pointer items-center gap-3 border-0 bg-transparent py-2 pr-3.5 pl-2.5 text-left text-ink"
                >
                  <DishImage cover={dish.cover} className="h-12 w-[60px] rounded-xl" icon={24} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[17px] leading-[22px] font-semibold">{dish.title}</span>
                    <span className={`block text-[13px] leading-[18px] ${TONE_CLASS[note.tone]}`}>{note.text}</span>
                  </span>
                  {on && <CheckCircle size={28} weight="fill" className="flex-none" aria-hidden="true" />}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="t-sub m-0 px-1.5">Рецептів ще немає. Додай їх у «Рецептах», і тут буде з чого вибрати.</p>
      )}

      <div className="no-scrollbar -mx-4 flex flex-none gap-2 overflow-x-auto px-4">
        {(["ORDER", "LEFTOVERS", "ASK"] as const).map((kind) => {
          const on = plan?.kind === kind;
          return (
            <button
              key={kind}
              type="button"
              aria-pressed={on}
              onClick={() => pick(kind)}
              className={`box-border flex min-h-11 flex-none cursor-pointer items-center rounded-[22px] border-0 px-4 text-[16px] leading-5 font-[550] whitespace-nowrap ${on ? "bg-ink text-inv" : "bg-fill text-ink"}`}
            >
              {{ ORDER: "Замовимо", LEFTOVERS: "Залишки", ASK: "Спитати всіх" }[kind]}
            </button>
          );
        })}
      </div>

      {plan && (
        <div className="flex flex-none flex-col gap-2.5">
          <div className="flex items-center justify-between px-1">
            <h2 className="m-0 text-[17px] leading-[22px] font-semibold">{days && onMove ? "Перенести на" : ""}</h2>
            <button
              type="button"
              disabled={busy}
              onClick={() => actions.clear.mutate({ date, meal })}
              className="-my-[11px] min-h-11 cursor-pointer border-0 bg-transparent p-0 text-[17px] text-danger"
            >
              Прибрати
            </button>
          </div>
          {days && onMove && (
            <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
              {days
                .filter((d) => d !== date)
                .map((d) => (
                  <button
                    key={d}
                    type="button"
                    disabled={busy}
                    onClick={() => actions.move.mutate({ date, meal, to: d }, { onSuccess: () => onMove(d) })}
                    className="box-border flex min-h-11 flex-none cursor-pointer items-center rounded-[22px] border-0 bg-surface px-4 text-[16px] leading-5 font-[550] whitespace-nowrap text-ink"
                  >
                    {weekdayShort(d)} {dayNumber(d)}
                  </button>
                ))}
            </div>
          )}
        </div>
      )}

      <Button size="lg" className="flex-none" onClick={onClose}>
        Готово
      </Button>
    </ActionSheet>
  );
}

// ---------- «Кухня → Меню» ----------

/** «Сніданок, готуєш ти», «Обід, зготувала Оля». */
function cookLine(meal: Meal, plan: PlanView, members: Members): string {
  const cook = firstName(members, plan.cookId);
  if (!cook) return MEAL_NAMES[meal];
  if (plan.cooked) return `${MEAL_NAMES[meal]}, ${byGender(cook.displayName, "зготував", "зготувала")} ${cook.isMe ? "ти" : cook.displayName}`;
  return `${MEAL_NAMES[meal]}, ${cook.isMe ? "готуєш ти" : `готує ${cook.displayName}`}`;
}

/** «Оля й Соломія вже вибрали». */
function chosenText(people: string[], members: Members): string {
  const who = members.filter((m) => people.includes(m.id)).sort((a, b) => Number(b.isMe) - Number(a.isMe));
  if (who.length === 0) return "Ще ніхто не вибрав";
  if (who.length === 1) {
    const [one] = who;
    return `${one.isMe ? "Ти" : one.displayName} вже ${byGender(one.displayName, "вибрав", "вибрала")}`;
  }
  const names = who.map((m) => (m.isMe ? "Ти" : m.displayName));
  const before = names[names.length - 2];
  // «Оля й Соломія», але «Тарас і Соломія»: після приголосного «і».
  const and = /[аеєиіїоуюя]$/i.test(before) ? "й" : "і";
  return `${names.slice(0, -1).join(", ")} ${and} ${names[names.length - 1]} вже вибрали`;
}

type Picking = { date: string; meal: Meal; plan: PlanView | null; title: string };

export function MenuPane({ spaceId }: { spaceId: string | undefined }) {
  const menu = useMenu(spaceId);
  const space = useSpace(spaceId);
  const [picking, setPicking] = useState<Picking | null>(null);

  if (!menu.data || !space.data || !spaceId) {
    return (
      <>
        <main className="flex flex-1 flex-col gap-4 px-4">
          <Skeleton className="h-[260px] rounded-[22px]" />
          <Skeleton className="h-[110px] rounded-[22px]" />
        </main>
        <TabBar />
      </>
    );
  }
  const members = space.data.members;
  // Аркуш тримає свіжий запис: після вибору страви він уже з бази, а не той, з яким відкрили.
  const live = picking ? (menu.data.meals.find((m) => m.meal === picking.meal)?.plan ?? null) : null;

  return (
    <>
      <main className="flex flex-1 flex-col gap-6 px-4 pt-1" style={{ paddingBottom: "calc(120px + var(--inset-bottom))" }}>
        <section className="flex flex-col gap-2.5">
          <h2 className="t-2 m-0 px-1 text-ink">Сьогодні</h2>
          <div className="overflow-hidden rounded-[22px] bg-surface">
            {menu.data.meals.map((slot) => (
              <TodayMeal
                key={slot.meal}
                spaceId={spaceId}
                today={menu.data.today}
                slot={slot}
                members={members}
                onPick={() => setPicking({ date: menu.data.today, meal: slot.meal, plan: slot.plan, title: `Сьогодні, ${MEAL_NAMES[slot.meal].toLocaleLowerCase("uk")}` })}
              />
            ))}
          </div>
        </section>

        <WeekStrip week={menu.data.week} />

        {menu.data.ask.show && (
          <Link href="/kitchen/ask" className="flex min-h-[68px] items-center gap-3 rounded-[22px] bg-surface px-4 no-underline">
            <span className="min-w-0 flex-1">
              <span className="block text-[17px] leading-[22px] font-semibold text-ink">Що хочеш завтра?</span>
              <span className="t-sub block">{chosenText(menu.data.ask.people, members)}</span>
            </span>
            <CaretRight size={18} weight="bold" className="flex-none text-faint" aria-hidden="true" />
          </Link>
        )}
      </main>
      <TabBar />
      {picking && (
        <PickSheet
          spaceId={spaceId}
          date={picking.date}
          meal={picking.meal}
          title={picking.title}
          plan={live}
          members={members}
          onClose={() => setPicking(null)}
        />
      )}
    </>
  );
}

function Row({ href, onClick, children }: { href?: string; onClick?: () => void; children: ReactNode }) {
  const className = "box-border flex min-h-[84px] w-full items-center gap-3.5 py-2.5 pr-3.5 pl-3 text-left no-underline shadow-[0_1px_0_var(--line)]";
  if (href) {
    return (
      <Link href={href} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} className={`${className} cursor-pointer border-0 bg-transparent`}>
      {children}
    </button>
  );
}

function TodayMeal({
  spaceId,
  today,
  slot,
  members,
  onPick,
}: {
  spaceId: string;
  today: string;
  slot: MenuDay["meals"][number];
  members: Members;
  onPick: () => void;
}) {
  const { meal, plan, choices } = slot;
  // Вирішують разом: хтось уже сказав, чого хоче, або страва є, а кухаря ще немає.
  const deciding = !plan?.cooked && (choices.length > 0 || (plan?.kind === "RECIPE" && (!plan.cookId || !plan.dish)));
  if (deciding) return <Deciding spaceId={spaceId} today={today} slot={slot} members={members} onPick={onPick} />;

  if (!plan) {
    return (
      <Row onClick={onPick}>
        <span aria-hidden="true" className="box-border flex size-[62px] flex-none items-center justify-center rounded-2xl border-2 border-dashed border-faint text-muted">
          <Plus size={24} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="t-sub block">{MEAL_NAMES[meal]}</span>
          <span className="block text-[17px] leading-[22px] text-muted">Вибрати страву</span>
        </span>
      </Row>
    );
  }
  return (
    <Row href={plan.dish ? `/kitchen/recipes/${plan.dish.id}?from=menu` : undefined} onClick={plan.dish ? undefined : onPick}>
      <DishImage cover={plan.dish?.cover ?? null} kind={plan.kind} className="size-[62px] rounded-2xl" icon={28} />
      <span className="min-w-0 flex-1">
        <span className="t-sub block">{cookLine(meal, plan, members)}</span>
        <span className="block truncate text-[17px] leading-[22px] font-semibold text-ink">{planTitle(plan)}</span>
      </span>
      {plan.cooked ? (
        <CheckCircle size={26} weight="fill" className="flex-none text-have" aria-label="Зготовано" />
      ) : (
        <CookAvatar members={members} cookId={plan.cookId} size={34} />
      )}
    </Row>
  );
}

/** «Вечеря. Що готуємо?»: страви, яких хочуть, потім «Я готую», «Попросити» чи «Колесо». */
function Deciding({
  spaceId,
  today,
  slot,
  members,
  onPick,
}: {
  spaceId: string;
  today: string;
  slot: MenuDay["meals"][number];
  members: Members;
  onPick: () => void;
}) {
  const { meal, plan, choices } = slot;
  const actions = useMenuActions(spaceId);
  const home = useHomeTasks(spaceId);
  const space = useSpace(spaceId);
  const [asking, setAsking] = useState(false);
  const me = members.find((m) => m.isMe);
  const dish = plan?.kind === "RECIPE" ? plan.dish : null;
  const cook = firstName(members, plan?.cookId ?? null);
  const tiles: (DishState & { people: string[] })[] = choices.length ? choices : dish ? [{ ...dish, people: [] }] : [];
  const busy = actions.choose.isPending || actions.clear.isPending;

  const heading = !dish ? "Що готуємо?" : !cook ? "Хто готує?" : `${dish.title}, ${cook.isMe ? "готуєш ти" : `готує ${cook.displayName}`}`;
  // Колесо вже вибрало кухаря, а страви ще немає: «Вечеря, готує Оля».
  const label = !dish && cook ? `${MEAL_NAMES[meal]}, ${cook.isMe ? "готуєш ти" : `готує ${cook.displayName}`}` : MEAL_NAMES[meal];
  const mine = !!cook?.isMe;

  return (
    <div className="flex flex-col gap-4 px-3.5 pt-4 pb-3.5 shadow-[0_1px_0_var(--line)]">
      <div>
        <span className="t-sub block">{label}</span>
        <h3 className="t-2 m-0 text-ink">{heading}</h3>
      </div>
      <div className="no-scrollbar -mx-3.5 flex gap-2.5 overflow-x-auto px-3.5">
        {tiles.map((tile) => {
          const on = dish?.id === tile.id;
          const note = tile.haveAll ? "усе є вдома" : tile.missing > 0 ? `бракує ${tile.missing}` : `${tile.listed.join(", ").toLocaleLowerCase("uk")} в покупках`;
          return (
            <button
              key={tile.id}
              type="button"
              aria-pressed={on}
              disabled={busy}
              onClick={() => (on ? actions.clear.mutate({ date: today, meal }) : actions.choose.mutate({ date: today, meal, kind: "RECIPE", recipeId: tile.id }))}
              className="flex min-w-0 cursor-pointer flex-col gap-2 border-0 bg-transparent p-0 text-left text-ink"
              style={{ flex: tiles.length > 2 ? "0 0 calc(50% - 20px)" : "1 1 0", opacity: dish && !on ? 0.45 : 1 }}
            >
              <span className="relative block rounded-[18px]" style={{ boxShadow: `0 0 0 3px ${on ? "var(--ink)" : "transparent"}` }}>
                <DishImage cover={tile.cover} className="h-28 w-full rounded-[18px]" icon={40} />
                {tile.people.length > 0 && (
                  <span className="absolute bottom-2 left-2 flex">
                    {members
                      .filter((m) => tile.people.includes(m.id))
                      .map((m, i) => (
                        <span key={m.id} className="flex rounded-full shadow-[0_0_0_2px_var(--surface)]" style={{ marginLeft: i ? -8 : 0 }}>
                          <Avatar plaid={m.plaid} name={m.displayName} size={32} />
                        </span>
                      ))}
                  </span>
                )}
              </span>
              <span>
                <span className="block text-[17px] leading-[22px] font-semibold">{tile.title}</span>
                <span className="t-sub">{note}</span>
              </span>
            </button>
          );
        })}
        {tiles.length === 0 && (
          <button
            type="button"
            onClick={onPick}
            className="box-border flex h-28 flex-1 cursor-pointer items-center justify-center gap-2.5 rounded-[18px] border-2 border-dashed border-faint bg-transparent text-[17px] text-muted"
          >
            <Plus size={20} aria-hidden="true" />
            Вибрати страву
          </button>
        )}
      </div>
      {dish && me && (
        <div className="flex gap-2">
          <Button
            variant="secondary"
            className={`flex-1 px-0! ${mine ? "bg-ink! text-inv!" : ""}`}
            aria-pressed={mine}
            disabled={actions.cook.isPending}
            onClick={() => actions.cook.mutate({ date: today, meal, cookId: mine ? null : me.id })}
          >
            Я готую
          </Button>
          <Button variant="secondary" className="px-0!" style={{ flex: 1.25 }} disabled={!home.data || !space.data} onClick={() => setAsking(true)}>
            Попросити
          </Button>
          <Link href={`/kitchen/wheel?date=${today}&meal=${meal}`} className="box-border flex min-h-[50px] flex-1 items-center justify-center rounded-[25px] bg-fill text-[17px] font-semibold text-ink no-underline">
            Колесо
          </Link>
        </div>
      )}
      {asking && home.data && space.data && dish && (
        <TaskForm
          spaceId={spaceId}
          today={home.data.today}
          members={space.data.members}
          me={space.data.me.id}
          suggestions={home.data.suggestions}
          recipe={{ id: dish.id, title: dish.title }}
          onCreated={(assigneeId) => (assigneeId ? actions.cook.mutateAsync({ date: today, meal, cookId: assigneeId, via: "REQUEST" }) : undefined)}
          onClose={() => setAsking(false)}
        />
      )}
    </div>
  );
}

/** Вечері наступних днів; тап веде в «Меню на тиждень». */
function WeekStrip({ week }: { week: MenuDay["week"] }) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3 px-1">
        <h2 className="t-2 m-0 text-ink">Тиждень</h2>
        <Link href="/kitchen/week" className="-my-2 flex min-h-11 items-center gap-1 text-[15px] text-muted no-underline">
          Увесь
          <CaretRight size={15} weight="bold" aria-hidden="true" />
        </Link>
      </div>
      <div className="no-scrollbar -mx-4 flex gap-2.5 overflow-x-auto px-4">
        {week.map(({ date, plan }) => (
          <Link key={date} href="/kitchen/week" className="flex w-[84px] flex-none flex-col gap-1.5 no-underline">
            <span className="text-[13px] leading-4 text-muted">
              {weekdayShort(date).toLocaleLowerCase("uk")} {dayNumber(date)}
            </span>
            {plan ? (
              <DishImage cover={plan.dish?.cover ?? null} kind={plan.kind} className="h-16 w-[84px] rounded-2xl" icon={24} quiet />
            ) : (
              <span aria-hidden="true" className="box-border flex h-16 w-[84px] items-center justify-center rounded-2xl border-2 border-dashed border-faint text-muted">
                <Plus size={24} />
              </span>
            )}
            <span className="truncate text-[13px] leading-4 font-[550] text-ink">{plan ? planTitle(plan) : "Вибрати"}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
