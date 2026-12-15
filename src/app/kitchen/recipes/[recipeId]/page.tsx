"use client";

import { BookOpen, Check, Clock, PencilSimple } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useCallback, useEffect, useState, type ReactNode } from "react";
import { amountText, minutesText, portions, scaleAmount } from "@/domain/recipes/ingredients";
import { showBackButton } from "@/telegram";
import { Button, IconButton, buttonClass } from "@/ui/button";
import { PillStepper } from "@/ui/controls";
import { Skeleton } from "@/ui/skeleton";
import { Toast } from "@/ui/toast";
import { api, ApiError } from "../../../_client/api";
import { useCurrentSpaceId, useHomeTasks, useRecipe, useSpace, type RecipeView } from "../../../_client/data";
import { ProductPicture } from "../../../_screens/item-form";
import { RecipeForm } from "../../../_screens/recipe-form";
import { Cover } from "../../../_screens/recipes";
import { TaskForm } from "../../../_screens/task-form";

const SERVINGS_MAX = 12;

type Ingredient = RecipeView["ingredients"][number];

export default function RecipePage({ params }: { params: Promise<{ recipeId: string }> }) {
  const { recipeId } = use(params);
  const router = useRouter();
  const spaceId = useCurrentSpaceId();
  const recipe = useRecipe(spaceId, recipeId);
  // Рецепт відкривають і з «Рецептів», і з меню дня: «Назад» веде туди, звідки прийшли.
  const back = useCallback(
    () => router.push(new URLSearchParams(window.location.search).get("from") === "menu" ? "/kitchen" : "/kitchen?tab=recipes"),
    [router],
  );
  useEffect(() => showBackButton(back), [back]);

  if (recipe.error instanceof ApiError) {
    return (
      <main className="flex min-h-dvh flex-col gap-3 px-5" style={{ paddingTop: "calc(68px + var(--inset-top))" }}>
        <h2 className="t-2 m-0">Цього рецепта вже немає</h2>
      </main>
    );
  }
  if (!recipe.data || !spaceId) {
    return (
      <div className="flex min-h-dvh flex-col gap-4 px-4" style={{ paddingTop: "calc(68px + var(--inset-top))" }}>
        <Skeleton className="h-[220px] rounded-[30px]" />
        <Skeleton className="h-[180px] rounded-[22px]" />
      </div>
    );
  }
  return <RecipeScreen key={recipe.data.id} spaceId={spaceId} recipe={recipe.data} onGone={back} />;
}

/** Порції змінюють кількості: грами й мілілітри до десятка, штуки вгору (4.5). */
function scaled(item: Ingredient, from: number, to: number): string {
  if (item.amount === null) return item.optional ? "за бажанням" : "";
  return amountText(scaleAmount(item.amount, item.unit, from, to), item.unit);
}

function RecipeScreen({ spaceId, recipe, onGone }: { spaceId: string; recipe: RecipeView; onGone: () => void }) {
  const client = useQueryClient();
  const router = useRouter();
  const space = useSpace(spaceId);
  const home = useHomeTasks(spaceId);
  const [servings, setServings] = useState(recipe.servings);
  const [cooking, setCooking] = useState(false);
  const [cooked, setCooked] = useState(false);
  const [ranOut, setRanOut] = useState<string[]>([]);
  const [off, setOff] = useState<string[]>([]);
  // Позначку «для цієї страви» обіцяємо лише тоді, коли додали саме звідси, а не через «Закінчилось».
  const [added, setAdded] = useState(false);
  const [sheet, setSheet] = useState<"edit" | "ask" | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const closeToast = useCallback(() => setToast(null), []);
  const closeSheet = useCallback(() => setSheet(null), []);

  const missing = recipe.ingredients.filter((i) => i.missing);
  const atHome = recipe.ingredients.filter((i) => !i.missing);
  const toBuy = missing.filter((i) => !i.listed && !off.includes(i.productId));
  const allListed = missing.length > 0 && missing.every((i) => i.listed);
  const shopping = missing.length > 0 && !cooking && !cooked;

  const buy = useMutation({
    mutationFn: () =>
      api(`/spaces/${spaceId}/recipes/${recipe.id}/buy`, {
        method: "POST",
        body: JSON.stringify({ servings, productIds: toBuy.map((i) => i.productId) }),
      }),
    onSuccess: () => setAdded(true),
    onError: () => setToast("Не вийшло додати. Спробуй ще раз"),
    onSettled: () => client.invalidateQueries({ queryKey: [spaceId] }),
  });

  const done = useMutation({
    mutationFn: () => api(`/spaces/${spaceId}/recipes/${recipe.id}/cooked`, { method: "POST", body: JSON.stringify({ ranOut }) }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: [spaceId] });
      router.push("/shopping");
    },
    onError: () => setToast("Не вийшло додати. Спробуй ще раз"),
  });

  const stepper = (
    <PillStepper
      text={portions(servings)}
      lessLabel="Менше порцій"
      moreLabel="Більше порцій"
      canLess={servings > 1}
      canMore={servings < SERVINGS_MAX}
      width={shopping ? 74 : 68}
      onLess={() => setServings((n) => Math.max(1, n - 1))}
      onMore={() => setServings((n) => Math.min(SERVINGS_MAX, n + 1))}
    />
  );

  const origin = recipe.origin ? `${recipe.origin} рецепт` : recipe.source;
  // Картка заходить на фото на 42 px, як у макеті; сама висота фото залежить від відступу Telegram згори.
  const sheetTop = shopping ? 176 : 196;

  return (
    <div className="relative flex min-h-dvh flex-col bg-ground text-ink">
      <div className="absolute inset-x-0 top-0" style={{ height: `calc(${56 + sheetTop + 42}px + var(--inset-top))` }}>
        <Cover src={recipe.cover} className="size-full" />
      </div>
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-[120px]"
        style={{ background: "linear-gradient(color-mix(in srgb, var(--shade) 45%, transparent), transparent)" }}
      />
      <header className="relative flex flex-none justify-end px-4" style={{ paddingTop: "calc(12px + var(--inset-top))" }}>
        <IconButton label="Змінити рецепт" onClick={() => setSheet("edit")}>
          <PencilSimple size={22} aria-hidden="true" />
        </IconButton>
      </header>

      <main
        className="relative flex flex-1 flex-col gap-6 rounded-t-[30px] bg-ground px-4 pt-6"
        style={{ marginTop: sheetTop, paddingBottom: "calc(130px + var(--inset-bottom))" }}
      >
        {cooked ? (
          <>
            <div className="px-1">
              <h1 className="t-large m-0">Смачного!</h1>
              <p className="m-0 mt-1.5 text-[17px] leading-6 text-muted">Що закінчилось? Торкнись, і воно піде в покупки.</p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {recipe.ingredients.map((i) => {
                const used = ranOut.includes(i.productId);
                return (
                  <button
                    key={i.productId}
                    type="button"
                    aria-pressed={used}
                    onClick={() => setRanOut((now) => (used ? now.filter((x) => x !== i.productId) : [...now, i.productId]))}
                    className={`flex min-h-[72px] cursor-pointer items-center gap-3 rounded-[20px] border-0 px-3.5 text-left text-[16px] leading-5 font-[550] ${used ? "bg-ink text-inv" : "bg-surface text-ink"}`}
                  >
                    <ProductPicture src={i.picture} size={38} />
                    <span className="min-w-0 truncate">{i.name.split(" ")[0]}</span>
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <>
            <div className="px-1">
              <h1 className="t-large m-0">{recipe.title}</h1>
              {(recipe.minutes || origin) && (
                <div className="mt-2 flex items-center gap-[18px] text-[15px] text-muted">
                  {recipe.minutes && (
                    <span className="flex items-center gap-[5px]">
                      <Clock size={20} aria-hidden="true" />
                      {minutesText(recipe.minutes)}
                    </span>
                  )}
                  {origin && (
                    <span className="flex min-w-0 items-center gap-[5px]">
                      <BookOpen size={20} className="flex-none" aria-hidden="true" />
                      <span className="truncate">{origin}</span>
                    </span>
                  )}
                </div>
              )}
            </div>

            {shopping ? (
              <>
                <section className="flex flex-col gap-2.5">
                  <Heading title={allListed ? "У покупках" : "Бракує"} end={stepper} />
                  <ul className="m-0 flex-none list-none overflow-hidden rounded-[22px] bg-missbg p-0">
                    {missing.map((i) => {
                      const on = i.listed || !off.includes(i.productId);
                      return (
                        <li key={i.productId}>
                          <button
                            type="button"
                            aria-pressed={on}
                            disabled={i.listed}
                            onClick={() => setOff((now) => (on ? [...now, i.productId] : now.filter((x) => x !== i.productId)))}
                            className="flex min-h-16 w-full cursor-pointer items-center gap-3 border-0 bg-transparent pr-4 pl-3.5 text-left text-[17px] text-ink disabled:cursor-default"
                          >
                            <span
                              className={`box-border flex size-[26px] flex-none items-center justify-center rounded-full border-2 text-white ${on ? "border-toggle bg-toggle" : "border-faint bg-transparent"}`}
                            >
                              {on && <Check size={15} weight="bold" aria-hidden="true" />}
                            </span>
                            <ProductPicture src={i.picture} size={38} />
                            <span className="min-w-0 flex-1 font-semibold">{i.name}</span>
                            <span>{scaled(i, recipe.servings, servings)}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  <p aria-live="polite" className="t-foot m-0 px-1.5">
                    {!allListed
                      ? "Зніми позначку, якщо щось уже є"
                      : added
                        ? `Додали з позначкою «${recipe.title}». Як купиш, усе саме переїде в запаси.`
                        : "Як купиш, усе саме переїде в запаси."}
                  </p>
                </section>
                {atHome.length > 0 && (
                  <section className="flex flex-col gap-2.5">
                    <h2 className="t-2 m-0 px-1">Уже вдома</h2>
                    <IngredientList items={atHome} from={recipe.servings} to={servings} />
                  </section>
                )}
              </>
            ) : (
              <section className="flex flex-col gap-2.5">
                <Heading title="Продукти" end={stepper} />
                {recipe.ingredients.length > 0 && <IngredientList items={recipe.ingredients} from={recipe.servings} to={servings} low />}
              </section>
            )}

            {recipe.steps.length > 0 && (
              <section className="flex flex-col gap-3.5 px-1">
                <h2 className="t-2 m-0">Кроки</h2>
                <ol className="m-0 flex list-none flex-col gap-3.5 p-0">
                  {recipe.steps.map((step, n) => (
                    <li key={n} className="flex gap-3.5">
                      <span className="flex size-7 flex-none items-center justify-center rounded-full bg-ink text-[15px] font-[650] text-inv">{n + 1}</span>
                      <span className="pt-0.5 text-[17px] leading-6">{step}</span>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {recipe.photos.length > 0 && (
              <section className="flex flex-col gap-2.5">
                <h2 className="t-2 m-0 px-1">Фото з зошита</h2>
                <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
                  {recipe.photos.map((url) => (
                    <a key={url} href={url} target="_blank" rel="noreferrer" className="flex-none">
                      {/* eslint-disable-next-line @next/next/no-img-element -- підписане посилання на своє фото */}
                      <img src={url} alt="Сторінка зошита" className="block h-40 w-[120px] rounded-[18px] object-cover" />
                    </a>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </main>

      <div
        className="fixed inset-x-0 bottom-0 z-[5] flex gap-2 px-4 pt-[30px]"
        style={{ paddingBottom: "calc(30px + var(--inset-bottom))", background: "linear-gradient(transparent, var(--ground) 30%)" }}
      >
        {cooked ? (
          <Button size="lg" className="flex-1" disabled={done.isPending} onClick={() => (ranOut.length ? done.mutate() : onGone())}>
            {ranOut.length ? `У покупки: ${ranOut.length}` : "Усе ще є"}
          </Button>
        ) : shopping ? (
          <>
            {allListed ? (
              <Link href="/shopping" className={buttonClass("primary", "lg", "flex-1")}>
                Відкрити покупки
              </Link>
            ) : (
              <Button size="lg" className="flex-1" disabled={buy.isPending} onClick={() => (toBuy.length ? buy.mutate() : setCooking(true))}>
                {toBuy.length ? `Докупити: ${toBuy.length}` : "Усе є, готуємо"}
              </Button>
            )}
            <Link href="/kitchen/week" className={buttonClass("secondary", "lg", "px-5")}>
              У меню
            </Link>
          </>
        ) : (
          <>
            <Button size="lg" className="flex-1" onClick={() => setCooked(true)}>
              Приготували
            </Button>
            <Button variant="secondary" size="lg" className="px-5" disabled={!space.data || !home.data} onClick={() => setSheet("ask")}>
              Попросити
            </Button>
          </>
        )}
      </div>

      {sheet === "edit" && (
        <RecipeForm
          spaceId={spaceId}
          start={{
            ...recipe.edit,
            id: recipe.id,
            cover: recipe.edit.cover && recipe.cover ? { name: recipe.edit.cover, url: recipe.cover } : null,
            photos: recipe.edit.photos.map((name, i) => ({ name, url: recipe.photos[i] })),
          }}
          onClose={closeSheet}
          onDeleted={onGone}
          onProblem={setToast}
        />
      )}
      {sheet === "ask" && space.data && home.data && (
        <TaskForm
          spaceId={spaceId}
          today={home.data.today}
          members={space.data.members}
          me={space.data.me.id}
          suggestions={home.data.suggestions}
          recipe={{ id: recipe.id, title: recipe.title }}
          onClose={closeSheet}
        />
      )}
      {toast && <Toast text={toast} onClose={closeToast} />}
    </div>
  );
}

function Heading({ title, end }: { title: string; end: ReactNode }) {
  return (
    <div className="flex items-center justify-between px-1">
      <h2 className="t-2 m-0">{title}</h2>
      {end}
    </div>
  );
}

function IngredientList({ items, from, to, low }: { items: Ingredient[]; from: number; to: number; low?: boolean }) {
  return (
    <ul className="m-0 flex-none list-none overflow-hidden rounded-[22px] bg-surface py-0 pr-4 pl-3">
      {items.map((i) => (
        <li key={i.productId} className="flex min-h-[58px] items-center gap-3 shadow-[0_1px_0_var(--line)]">
          <ProductPicture src={i.picture} size={36} />
          <span className="min-w-0 flex-1">{i.name}</span>
          {low && i.level === "LOW" && (
            <span className="inline-flex h-[26px] items-center rounded-[13px] bg-missbg px-2.5 text-[13px] leading-[18px] font-semibold text-miss">мало</span>
          )}
          <span className="t-sub">{scaled(i, from, to)}</span>
        </li>
      ))}
    </ul>
  );
}
