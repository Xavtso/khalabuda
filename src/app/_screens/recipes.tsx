"use client";

import { CheckCircle, CookingPot, MagnifyingGlass } from "@phosphor-icons/react";
import Link from "next/link";
import { useState } from "react";
import { normalizeName } from "@/domain/products/catalog";
import { minutesText } from "@/domain/recipes/ingredients";
import { Chip, ChipRow } from "@/ui/controls";
import { Skeleton } from "@/ui/skeleton";
import { TabBar } from "@/ui/tabs";
import { useRecipes, type RecipeCard } from "../_client/data";
import { ProductPicture } from "./item-form";

const FILTERS = ["Усе є вдома", "До 30 хв", "Сімейні"] as const;
type Filter = (typeof FILTERS)[number];
const QUICK_MINUTES = 30;

/** Сімейний — чийсь із рідних; «Наш» і без позначки — ні. */
export const isFamily = (origin: string | null) => !!origin && origin !== "Наш";

/** «25 хв, бабусин рецепт». */
export function recipeMeta(recipe: { minutes: number | null; origin: string | null }): string {
  return [recipe.minutes ? minutesText(recipe.minutes) : null, isFamily(recipe.origin) ? `${recipe.origin!.toLocaleLowerCase("uk")} рецепт` : null]
    .filter(Boolean)
    .join(", ");
}

const PASSES: Record<Filter, (r: RecipeCard) => boolean> = {
  "Усе є вдома": (r) => r.haveAll,
  "До 30 хв": (r) => r.minutes !== null && r.minutes <= QUICK_MINUTES,
  Сімейні: (r) => isFamily(r.origin),
};

/** «Рецепти»: пошук за стравою й продуктом, фільтри, картки з «Усе є» або тим, чого бракує. */
export function RecipesPane({ spaceId }: { spaceId: string | undefined }) {
  const recipes = useRecipes(spaceId);
  const [query, setQuery] = useState("");
  const [on, setOn] = useState<Filter[]>([]);
  const q = normalizeName(query);
  const shown = (recipes.data ?? []).filter(
    (r) =>
      on.every((f) => PASSES[f](r)) &&
      (!q || normalizeName(r.title).includes(q) || r.products.some((p) => normalizeName(p).includes(q))),
  );

  return (
    <>
      <main className="flex flex-1 flex-col gap-4" style={{ paddingBottom: "calc(120px + var(--inset-bottom))" }}>
        <label className="mx-4 flex h-11 flex-none items-center gap-2 rounded-[22px] bg-fill px-3.5 text-muted">
          <MagnifyingGlass size={20} aria-hidden="true" />
          <input
            type="search"
            aria-label="Пошук рецептів"
            placeholder="Страва або продукт"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="box-border w-full min-w-0 rounded-md border-0 bg-transparent p-0 text-[17px] leading-[22px] text-ink outline-offset-4 outline-faint placeholder:text-muted"
          />
        </label>
        <div className="px-4">
          <ChipRow>
            {FILTERS.map((f) => (
              <Chip key={f} selected={on.includes(f)} onClick={() => setOn((now) => (now.includes(f) ? now.filter((x) => x !== f) : [...now, f]))}>
                {f}
              </Chip>
            ))}
          </ChipRow>
        </div>

        {!recipes.data ? (
          <div className="grid grid-cols-2 gap-x-3 gap-y-[22px] px-4 pt-1">
            <Skeleton className="h-[134px] rounded-[20px]" />
            <Skeleton className="h-[134px] rounded-[20px]" />
          </div>
        ) : recipes.data.length === 0 ? (
          <p className="t-sub m-0 p-6 text-center">Додай страву, яку готуєте найчастіше</p>
        ) : shown.length === 0 ? (
          <p className="t-sub m-0 p-6 text-center">Такого рецепта ще немає</p>
        ) : (
          <ul className="m-0 grid list-none grid-cols-2 gap-x-3 gap-y-[22px] px-4 pt-1">
            {shown.map((r) => (
              <li key={r.id}>
                <RecipeTile recipe={r} />
              </li>
            ))}
          </ul>
        )}
      </main>
      <TabBar />
    </>
  );
}

function RecipeTile({ recipe }: { recipe: RecipeCard }) {
  const meta = recipeMeta(recipe);
  return (
    <Link href={`/kitchen/recipes/${recipe.id}`} className="flex flex-col gap-2 no-underline">
      <Cover src={recipe.cover} className="h-[134px] w-full rounded-[20px]" />
      <span className="flex flex-col px-0.5">
        <span className="text-[17px] leading-[22px] font-semibold text-ink">{recipe.title}</span>
        {meta && <span className="t-sub">{meta}</span>}
      </span>
      {recipe.haveAll ? (
        <span className="inline-flex h-[26px] items-center gap-1 self-start rounded-[13px] bg-havebg pr-2.5 pl-1.5 text-[13px] leading-[18px] font-semibold whitespace-nowrap text-have">
          <CheckCircle size={18} weight="fill" aria-hidden="true" />
          Усе є
        </span>
      ) : (
        <span className="inline-flex h-[30px] items-center gap-1 self-start rounded-[15px] bg-missbg pr-3 pl-1.5 text-[13px] leading-[18px] font-semibold whitespace-nowrap text-miss">
          {recipe.missing.slice(0, 3).map((m) => (
            <ProductPicture key={m.name} src={m.picture} size={22} />
          ))}
          Бракує
        </span>
      )}
    </Link>
  );
}

/** Обкладинка рецепта; без фото — іконка на сірому, без картинок-заглушок (розділ 7 плану). */
export function Cover({ src, className = "" }: { src: string | null; className?: string }) {
  if (!src) {
    return (
      <span aria-hidden="true" className={`flex items-center justify-center bg-fill text-faint ${className}`}>
        <CookingPot size={44} />
      </span>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element -- підписане посилання на своє фото, next/image його не оптимізує
  return <img src={src} alt="" className={`block bg-fill object-cover ${className}`} />;
}
