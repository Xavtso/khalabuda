"use client";

import { CaretRight, Check, MagicWand, Plus } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { amountText } from "@/domain/recipes/ingredients";
import { weekdayTitle } from "@/domain/time";
import { ActionSheet } from "@/ui/action-sheet";
import { Avatar } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Segmented } from "@/ui/controls";
import { Skeleton } from "@/ui/skeleton";
import { Toast } from "@/ui/toast";
import { showBackButton } from "@/telegram";
import { api } from "../../_client/api";
import { useCurrentSpaceId, useMenuWeek, useSpace, type Meal, type MenuWeek, type NeedRow, type SpaceView } from "../../_client/data";
import { KIND_ROWS, MEALS, MEAL_NAMES, MEAL_PLURAL, TONE_CLASS, choiceTitle, dayNumber, daysWord, dishNote, weekdayShort } from "../../_client/kitchen-text";
import { DishImage, PickSheet, planTitle } from "../../_screens/menu";

type Day = MenuWeek["days"][number];
type Filled = { id: string; recipeId: string };

export default function WeekPage() {
  const router = useRouter();
  const spaceId = useCurrentSpaceId();
  const space = useSpace(spaceId);
  const [meal, setMeal] = useState<Meal>("DINNER");
  const week = useMenuWeek(spaceId, meal);
  const [open, setOpen] = useState<string | null>(null);
  const [shop, setShop] = useState(false);
  const [toast, setToast] = useState<{ text: string; undo?: Filled[] } | null>(null);
  const client = useQueryClient();
  const back = useCallback(() => router.push("/kitchen"), [router]);
  useEffect(() => showBackButton(back), [back]);
  const closeToast = useCallback(() => setToast(null), []);

  const fill = useMutation({
    mutationFn: () => api<{ filled: Filled[]; empty: number }>(`/spaces/${spaceId}/menu/fill`, { method: "POST", body: JSON.stringify({ meal }) }),
    onSuccess: ({ filled, empty }) => {
      const n = filled.length;
      if (n === 0) return setToast({ text: "Більше немає страв, для яких усе є" });
      // Не вистачило страв: кажемо про це, а не мовчки лишаємо дні порожніми (4.5).
      const rest = empty > 0 ? `. На ${empty} ${daysWord(empty)} страв не вистачило` : "";
      setToast({ text: `Заповнили ${n} ${daysWord(n)} з того, що є${rest}`, undo: filled });
    },
    onSettled: () => client.invalidateQueries({ queryKey: [spaceId, "menu"] }),
  });
  const undo = (filled: Filled[]) =>
    void api(`/spaces/${spaceId}/menu/fill/undo`, { method: "POST", body: JSON.stringify({ filled }) }).finally(() =>
      client.invalidateQueries({ queryKey: [spaceId, "menu"] }),
    );

  const data = week.data;
  const members = space.data?.members ?? [];
  const opened = data?.days.find((d) => d.date === open) ?? null;
  // «Заповнити» бачить лише справді порожні дні: там, де вже вибирають, не чіпаємо.
  const gaps = data?.days.filter((d) => !d.plan && d.wishes.length === 0).length ?? 0;
  const need = data?.need ?? [];

  return (
    <div className="relative flex min-h-dvh flex-col bg-ground text-ink">
      <header className="flex min-h-11 flex-none items-center justify-center px-4 pb-2" style={{ paddingTop: "calc(12px + var(--inset-top))" }}>
        <h1 className="t-head m-0">Меню на тиждень</h1>
      </header>
      <div className="mx-4 mt-1 mb-3.5 flex-none">
        <Segmented label="Прийом їжі" options={MEALS.map((m) => ({ value: m, label: MEAL_PLURAL[m] }))} value={meal} onChange={setMeal} />
      </div>

      <main className="flex flex-1 flex-col gap-4 px-4" style={{ paddingBottom: "calc(120px + var(--inset-bottom))" }}>
        {!data ? (
          <div className="flex flex-col gap-[9px]">
            {Array.from({ length: 7 }, (_, i) => (
              <Skeleton key={i} className="ml-12 h-[68px] rounded-[20px]" />
            ))}
          </div>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-[9px] p-0">
            {data.days.map((day) => (
              <li key={day.date} className="flex items-center gap-2.5">
                <span className="w-[38px] flex-none text-center">
                  <span className="block text-[13px] leading-4 text-muted">{weekdayShort(day.date)}</span>
                  <span className="block text-[20px] leading-6 font-bold">{dayNumber(day.date)}</span>
                </span>
                <DayCard day={day} today={data.today} members={members} onOpen={() => setOpen(day.date)} />
              </li>
            ))}
          </ul>
        )}
      </main>

      <div
        className="fixed inset-x-0 bottom-0 z-[5] flex gap-2 px-4 pt-[34px]"
        style={{ paddingBottom: "calc(30px + var(--inset-bottom))", background: "linear-gradient(transparent, var(--ground) 32%)" }}
      >
        {gaps > 0 && (
          <Button variant="secondary" size="lg" className="flex-1 px-3!" disabled={fill.isPending} onClick={() => fill.mutate()}>
            <MagicWand size={22} aria-hidden="true" />
            Заповнити
          </Button>
        )}
        {need.length > 0 && (
          <Button size="lg" className="flex-1 px-3!" onClick={() => setShop(true)}>
            Докупити: {need.length}
          </Button>
        )}
      </div>

      {toast && <Toast text={toast.text} onUndo={toast.undo ? () => undo(toast.undo!) : undefined} onClose={closeToast} />}

      {opened && spaceId && data && (
        <PickSheet
          spaceId={spaceId}
          date={opened.date}
          meal={meal}
          title={`${weekdayTitle(opened.date)}, ${MEAL_NAMES[meal].toLocaleLowerCase("uk")}`}
          plan={opened.plan}
          members={members}
          days={data.days.map((d) => d.date)}
          onMove={setOpen}
          onClose={() => setOpen(null)}
        />
      )}
      {shop && spaceId && <ShopSheet spaceId={spaceId} need={need} onClose={() => setShop(false)} />}
    </div>
  );
}

function DayCard({ day, today, members, onOpen }: { day: Day; today: string; members: SpaceView["members"]; onOpen: () => void }) {
  const { plan, wishes } = day;
  const card = "box-border flex h-[68px] min-w-0 flex-1 items-center gap-3 overflow-hidden rounded-[20px] bg-surface text-left";

  if (!plan && wishes.length > 0) {
    // «Паста чи деруни?»: страву ще вибирають. Сьогоднішню вирішують на «Кухні», решту — тут.
    const inner = (
      <>
        <span className="flex h-[68px] w-[84px] flex-none">
          {wishes.slice(0, 2).map((w, i) => (
            <DishImage key={i} cover={w.cover} className="h-[68px] flex-1" icon={20} />
          ))}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[17px] leading-[22px] font-semibold text-ink">{choiceTitle(wishes.map((w) => w.title))}</span>
          <span className="t-sub block">ще вибираєте</span>
        </span>
        <CaretRight size={18} weight="bold" className="mr-3.5 flex-none text-faint" aria-hidden="true" />
      </>
    );
    return day.date === today ? (
      <Link href="/kitchen" className={`${card} no-underline`}>
        {inner}
      </Link>
    ) : (
      <button type="button" onClick={onOpen} className={`${card} cursor-pointer border-0 p-0`}>
        {inner}
      </button>
    );
  }

  if (!plan) {
    return (
      <button
        type="button"
        aria-label={`${weekdayTitle(day.date)}, вибрати страву`}
        onClick={onOpen}
        className="box-border flex h-[68px] min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-[20px] border-2 border-dashed border-faint bg-transparent px-[18px] text-[17px] text-muted"
      >
        <Plus size={20} aria-hidden="true" />
        Вибрати страву
      </button>
    );
  }

  const note = plan.dish ? dishNote(plan.dish) : { text: KIND_ROWS[plan.kind]?.note ?? "", tone: "muted" as const };
  const cook = members.find((m) => m.id === plan.cookId);
  return (
    <button type="button" onClick={onOpen} className={`${card} cursor-pointer border-0 p-0`}>
      <DishImage cover={plan.dish?.cover ?? null} kind={plan.kind} className="h-[68px] w-[84px]" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[17px] leading-[22px] font-semibold text-ink">{planTitle(plan)}</span>
        <span className={`block truncate text-[15px] leading-5 ${plan.cooked ? "text-muted" : TONE_CLASS[note.tone]}`}>{plan.cooked ? "зготували" : note.text}</span>
      </span>
      {cook && (
        <span className="flex flex-none pr-3">
          <Avatar plaid={cook.plaid} name={cook.displayName} size={34} />
        </span>
      )}
    </button>
  );
}

/** «пʼятниця» для підпису «Паста з лососем, пʼятниця». */
const dayWord = (date: string) => weekdayTitle(date).toLocaleLowerCase("uk");

function whyText(row: NeedRow): string {
  const [first, ...more] = row.uses;
  // Та сама страва двічі: обидва дні читаються краще, ніж «і ще 1».
  if (more.length === 1 && more[0].title === first.title) return `${first.title}, ${dayWord(first.date)} і ${dayWord(more[0].date)}`;
  return `${first.title}, ${dayWord(first.date)}${more.length ? ` і ще ${more.length}` : ""}`;
}

/** «Докупити на тиждень»: усе, чого бракує до страв меню. Галочки знімають те, що купувати не треба. */
function ShopSheet({ spaceId, need, onClose }: { spaceId: string; need: NeedRow[]; onClose: () => void }) {
  const router = useRouter();
  const client = useQueryClient();
  const [skip, setSkip] = useState<string[]>([]);
  // Рядки одного продукту з різними одиницями йдуть у покупки одним рядком, тож і позначаються разом.
  const chosen = [...new Set(need.map((row) => row.productId))].filter((id) => !skip.includes(id));
  const count = need.filter((row) => !skip.includes(row.productId)).length;
  const add = useMutation({
    mutationFn: () => api(`/spaces/${spaceId}/menu/shopping`, { method: "POST", body: JSON.stringify({ productIds: chosen }) }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: [spaceId] });
      router.push("/shopping");
    },
  });

  return (
    <ActionSheet title="Докупити на тиждень" onClose={onClose} plain>
      <ul className="m-0 flex-none list-none overflow-hidden rounded-[22px] bg-surface p-0">
        {need.map((row) => {
          const on = !skip.includes(row.productId);
          return (
            <li key={`${row.productId}|${row.unit ?? ""}`} className="shadow-[0_1px_0_var(--line)]">
              <button
                type="button"
                aria-pressed={on}
                onClick={() => setSkip((now) => (on ? [...now, row.productId] : now.filter((id) => id !== row.productId)))}
                className="box-border flex min-h-[68px] w-full cursor-pointer items-center gap-3 border-0 bg-transparent px-4 py-2 text-left text-ink"
              >
                <span
                  className={`box-border flex size-[26px] flex-none items-center justify-center rounded-full border-2 text-white ${on ? "border-have bg-have" : "border-faint bg-transparent"}`}
                >
                  {on && <Check size={15} weight="bold" aria-hidden="true" />}
                </span>
                {row.picture ? (
                  // eslint-disable-next-line @next/next/no-img-element -- картинка продукту з public/pictures
                  <img src={row.picture} alt="" className="size-[38px] flex-none" />
                ) : (
                  <span aria-hidden="true" className="size-[38px] flex-none rounded-[10px] bg-fill" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block text-[17px] leading-[22px] font-semibold">{row.name}</span>
                  <span className="t-sub block truncate">{whyText(row)}</span>
                </span>
                <span className="flex-none text-[15px] leading-5">{amountText(row.amount, row.unit)}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="m-0 px-1.5 text-[13px] leading-[18px] text-muted">Те, що є вдома або вже в покупках, сюди не потрапляє.</p>
      <Button size="lg" className="flex-none" disabled={add.isPending} onClick={() => (count ? add.mutate() : onClose())}>
        {count ? `Додати в покупки: ${count}` : "Нічого не додавати"}
      </Button>
    </ActionSheet>
  );
}
