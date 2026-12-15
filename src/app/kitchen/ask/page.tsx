"use client";

import { CheckCircle } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { dayName, weekdayTitle } from "@/domain/time";
import { Avatar } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Sheet } from "@/ui/sheet";
import { Skeleton } from "@/ui/skeleton";
import { api } from "../../_client/api";
import { useCurrentSpaceId, useMealAsk, useMenu, useSpace, type Meal, type MealAskView } from "../../_client/data";
import { MEALS, MEAL_NAMES } from "../../_client/kitchen-text";
import { DishImage } from "../../_screens/menu";

/** «Що хочеш завтра?»: по страві на сніданок, обід і вечерю або «Байдуже». Сюди веде й кнопка зі зведення. */
export default function MealAskPage() {
  const router = useRouter();
  const spaceId = useCurrentSpaceId();
  const ask = useMealAsk(spaceId);
  const back = useCallback(() => router.push("/kitchen"), [router]);

  if (!ask.data || !spaceId) {
    return (
      <Sheet title="Що хочеш?" onCancel={back}>
        <Skeleton className="h-[140px] rounded-[18px]" />
        <Skeleton className="h-[140px] rounded-[18px]" />
      </Sheet>
    );
  }
  return <Ask key={ask.data.date} spaceId={spaceId} view={ask.data} onDone={back} />;
}

function Ask({ spaceId, view, onDone }: { spaceId: string; view: MealAskView; onDone: () => void }) {
  const client = useQueryClient();
  const space = useSpace(spaceId);
  const menu = useMenu(spaceId);
  const [picked, setPicked] = useState<Record<Meal, string | null>>(
    () => Object.fromEntries(view.meals.map((m) => [m.meal, m.mine])) as Record<Meal, string | null>,
  );
  const save = useMutation({
    mutationFn: () =>
      api(`/spaces/${spaceId}/menu/wishes`, {
        method: "PUT",
        body: JSON.stringify({ date: view.date, choices: MEALS.map((meal) => ({ meal, choice: picked[meal] })) }),
      }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: [spaceId, "menu"] });
      onDone();
    },
  });
  const members = space.data?.members ?? [];
  const toggle = (meal: Meal, choice: string) => setPicked((now) => ({ ...now, [meal]: now[meal] === choice ? null : choice }));
  const all = MEALS.every((meal) => picked[meal] !== null);
  // «Завтра, середа»; на інший день тижня — просто «Четвер».
  const today = menu.data?.today;
  const title = today && dayName(view.date, today) === "завтра" ? `Завтра, ${weekdayTitle(view.date).toLocaleLowerCase("uk")}` : weekdayTitle(view.date);

  return (
    <Sheet
      title={title}
      onCancel={onDone}
      footer={
        <Button size="lg" className="w-full" disabled={save.isPending} onClick={() => save.mutate()}>
          {all ? "Готово" : "Готово, решту вирішать без мене"}
        </Button>
      }
    >
      {view.meals.map(({ meal, options }) => (
        <section key={meal} className="flex flex-col gap-2.5">
          <h2 className="t-2 m-0 px-1 text-ink">{MEAL_NAMES[meal]}</h2>
          <div className="no-scrollbar -mx-4 flex items-start gap-3 overflow-x-auto px-4 py-1">
            {options.map((dish) => {
              const on = picked[meal] === dish.id;
              return (
                <button
                  key={dish.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(meal, dish.id)}
                  className="flex w-[138px] flex-none cursor-pointer flex-col gap-[7px] border-0 bg-transparent p-0 text-left text-ink"
                >
                  <span className="relative block rounded-[18px]" style={{ boxShadow: `0 0 0 3px ${on ? "var(--ink)" : "transparent"}` }}>
                    <DishImage cover={dish.cover} className="h-[100px] w-[138px] rounded-[18px]" icon={36} />
                    {dish.people.length > 0 && (
                      <span className="absolute bottom-2 left-2 flex" aria-hidden="true">
                        {members
                          .filter((m) => dish.people.includes(m.id))
                          .map((m, i) => (
                            <span key={m.id} className="flex rounded-full shadow-[0_0_0_2px_var(--surface)]" style={{ marginLeft: i ? -8 : 0 }}>
                              <Avatar plaid={m.plaid} name={m.displayName} size={28} />
                            </span>
                          ))}
                      </span>
                    )}
                    {on && (
                      <span className="absolute top-2 right-2 flex rounded-full bg-surface text-ink">
                        <CheckCircle size={28} weight="fill" aria-hidden="true" />
                      </span>
                    )}
                  </span>
                  <span className="text-[15px] leading-5 font-[550]">{dish.title}</span>
                </button>
              );
            })}
            <button
              type="button"
              aria-pressed={picked[meal] === "any"}
              onClick={() => toggle(meal, "any")}
              className={`h-[100px] w-28 flex-none cursor-pointer rounded-[18px] border-0 text-center text-[15px] font-semibold ${picked[meal] === "any" ? "bg-ink text-inv" : "bg-fill text-ink"}`}
            >
              Байдуже
            </button>
          </div>
        </section>
      ))}
    </Sheet>
  );
}
