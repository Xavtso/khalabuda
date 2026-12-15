"use client";

import { ArrowUp, Basket, BookOpen, Clock, X } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { normalizeName } from "@/domain/products/catalog";
import { amountText, minutesText, parseIngredient } from "@/domain/recipes/ingredients";
import { Button } from "@/ui/button";
import { Chip, ChipRow } from "@/ui/controls";
import { Field } from "@/ui/field";
import { Sheet } from "@/ui/sheet";
import { api } from "../_client/api";
import { useProductHints, type IngredientLine, type RecipeDraft, type RecipeInput } from "../_client/data";
import { ProductPicture } from "./item-form";

const TIMES = [15, 30, 40, 60, 120];
const ORIGINS = ["Наш", "Мамин", "Бабусин", "Татів"];
const OFTEN = ["Сіль", "Сметана", "Борошно", "Часник"];
const TITLE_MAX = 80;

type Photo = { name: string; url: string };

/** З чого починає форма: порожньо, з чернетки з посилання, з фото зошита або наявний рецепт. */
export interface RecipeStart {
  id?: string;
  title?: string;
  minutes?: number | null;
  origin?: string | null;
  steps?: string;
  servings?: number | null;
  ingredients?: IngredientLine[];
  cover?: Photo | null;
  photos?: Photo[];
  sourceUrl?: string | null;
}

async function upload(spaceId: string, picked: File, kind: "cover" | "notebook"): Promise<Photo> {
  const form = new FormData();
  form.append("photo", picked);
  form.append("kind", kind);
  const result = await api<{ photo: string; url: string }>(`/spaces/${spaceId}/photos`, { method: "POST", body: form });
  return { name: result.photo, url: result.url };
}

/** Наступний час у колі «15 хв → 30 хв → … → 2 год»; свій час з посилання стає на своє місце. */
const nextTime = (minutes: number | null) => TIMES.find((t) => minutes === null || t > minutes) ?? TIMES[0];

/**
 * «Новий рецепт» і «Змінити». Продукт дописують рядком «сметана 200 г»: назву, кількість і одиницю
 * розбирає той самий розбір, що й сервер.
 */
export function RecipeForm({
  spaceId,
  start,
  onClose,
  onDeleted,
  onProblem,
}: {
  spaceId: string;
  start: RecipeStart;
  onClose: () => void;
  onDeleted?: () => void;
  onProblem: (text: string) => void;
}) {
  const client = useQueryClient();
  const hints = useProductHints(spaceId);
  const editing = !!start.id;
  const [id] = useState(() => start.id ?? crypto.randomUUID());
  const [title, setTitle] = useState(start.title ?? "");
  const [minutes, setMinutes] = useState<number | null>(start.minutes ?? null);
  const [origin, setOrigin] = useState(start.origin ?? ORIGINS[0]);
  const [items, setItems] = useState<IngredientLine[]>(start.ingredients ?? []);
  const [line, setLine] = useState("");
  const [steps, setSteps] = useState(start.steps ?? "");
  const [cover, setCover] = useState<Photo | null>(start.cover ?? null);
  const [photos, setPhotos] = useState<Photo[]>(start.photos ?? []);
  const file = useRef<HTMLInputElement>(null);

  const pictureOf = (name: string) => hints.data?.find((h) => normalizeName(h.name) === normalizeName(name))?.picture ?? null;
  const push = (text: string) => {
    const parsed = parseIngredient(text);
    if (!parsed) return;
    setItems((now) => [...now, parsed]);
    setLine("");
  };

  const coverUpload = useMutation({
    mutationFn: (picked: File) => upload(spaceId, picked, "cover"),
    onSuccess: setCover,
    onError: () => onProblem("Фото не вийшло завантажити"),
  });

  const save = useMutation({
    mutationFn: () => {
      const body: RecipeInput = {
        title: title.trim(),
        minutes,
        origin,
        steps: steps.trim() || null,
        servings: start.servings ?? null,
        ingredients: items,
        cover: cover?.name ?? null,
        photos: photos.map((p) => p.name),
        sourceUrl: start.sourceUrl ?? null,
      };
      return editing
        ? api(`/spaces/${spaceId}/recipes/${id}`, { method: "PATCH", body: JSON.stringify(body) })
        : api(`/spaces/${spaceId}/recipes`, { method: "POST", body: JSON.stringify({ id, ...body }) });
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: [spaceId] });
      onClose();
    },
    onError: () => onProblem("Не вийшло зберегти. Спробуй ще раз"),
  });

  const remove = useMutation({
    mutationFn: () => api(`/spaces/${spaceId}/recipes/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: [spaceId, "recipes"] });
      (onDeleted ?? onClose)();
    },
    onError: () => onProblem("Не вийшло видалити. Спробуй ще раз"),
  });

  const often = OFTEN.filter((t) => !items.some((i) => normalizeName(i.name) === normalizeName(t)));
  const chip = "box-border flex min-h-11 flex-none cursor-pointer items-center justify-center gap-1.5 rounded-[22px] border-0 bg-fill px-3.5 text-[15px] leading-5 font-semibold whitespace-nowrap text-ink";

  return (
    <Sheet
      title={editing ? "Змінити" : "Новий рецепт"}
      onCancel={onClose}
      footer={
        <div className="flex flex-col gap-2">
          <Button size="lg" className="w-full" disabled={!title.trim() || save.isPending || coverUpload.isPending} onClick={() => save.mutate()}>
            Зберегти рецепт
          </Button>
          {editing && (
            <Button variant="danger" size="lg" className="w-full" disabled={remove.isPending} onClick={() => remove.mutate()}>
              Видалити
            </Button>
          )}
        </div>
      }
    >
      <div className="flex items-stretch gap-3.5">
        <button
          type="button"
          aria-label="Фото страви"
          onClick={() => file.current?.click()}
          disabled={coverUpload.isPending}
          className={`flex size-[108px] flex-none cursor-pointer items-center justify-center overflow-hidden rounded-[24px] border-0 bg-fill p-0 text-center text-[14px] leading-[18px] text-muted ${coverUpload.isPending ? "opacity-50" : ""}`}
        >
          {cover ? (
            // eslint-disable-next-line @next/next/no-img-element -- підписане посилання на своє фото
            <img src={cover.url} alt="" className="size-full object-cover" />
          ) : (
            "Фото страви"
          )}
        </button>
        <input
          ref={file}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const picked = e.target.files?.[0];
            if (picked) coverUpload.mutate(picked);
            e.target.value = "";
          }}
        />
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-2.5">
          <input
            type="text"
            aria-label="Назва страви"
            placeholder="Назва страви"
            value={title}
            maxLength={TITLE_MAX}
            onChange={(e) => setTitle(e.target.value)}
            className="box-border w-full min-w-0 rounded-md border-0 bg-transparent p-0 text-[28px] leading-[34px] font-[750] tracking-[-0.015em] text-ink outline-offset-4 outline-faint placeholder:text-muted"
          />
          <div className="flex gap-2">
            <button type="button" className={chip} onClick={() => setMinutes(nextTime(minutes))}>
              <Clock size={20} aria-hidden="true" />
              {minutes ? minutesText(minutes) : "Час"}
            </button>
            <button type="button" className={chip} onClick={() => setOrigin(ORIGINS[(ORIGINS.indexOf(origin) + 1) % ORIGINS.length])}>
              <BookOpen size={20} aria-hidden="true" />
              {origin}
            </button>
          </div>
        </div>
      </div>

      {photos.length > 0 && (
        <ul aria-label="Фото з зошита" className="no-scrollbar -mx-4 m-0 flex list-none gap-2 overflow-x-auto px-4 py-0">
          {photos.map((p) => (
            <li key={p.name} className="relative flex-none">
              <a href={p.url} target="_blank" rel="noreferrer" className="block">
                {/* eslint-disable-next-line @next/next/no-img-element -- підписане посилання на своє фото */}
                <img src={p.url} alt="Сторінка зошита" className="block h-24 w-[72px] rounded-[14px] object-cover" />
              </a>
              <button
                type="button"
                aria-label="Прибрати фото"
                onClick={() => setPhotos((now) => now.filter((x) => x.name !== p.name))}
                className="absolute -top-1.5 -right-1.5 flex size-7 cursor-pointer items-center justify-center rounded-full border-0 bg-ink p-0 text-inv"
              >
                <X size={14} weight="bold" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <section className="flex flex-col gap-2.5">
        <h2 className="t-2 m-0 px-1 text-ink">Продукти</h2>
        <div className="flex-none overflow-hidden rounded-[22px] bg-surface">
          <ul className="m-0 list-none p-0">
            {items.map((item, i) => (
              <li key={`${item.name}-${i}`} className="flex min-h-14 items-center gap-3 pr-1 pl-3 shadow-[0_1px_0_var(--line)]">
                {pictureOf(item.name) ? (
                  <ProductPicture src={pictureOf(item.name)} size={34} />
                ) : (
                  <span className="flex w-[34px] justify-center text-muted">
                    <Basket size={24} aria-hidden="true" />
                  </span>
                )}
                <span className="min-w-0 flex-1">{item.name}</span>
                <span className="t-sub">{item.amount !== null ? amountText(item.amount, item.unit) : item.optional ? "за бажанням" : ""}</span>
                <button
                  type="button"
                  aria-label={`Прибрати: ${item.name}`}
                  onClick={() => setItems((now) => now.filter((_, j) => j !== i))}
                  className="flex size-11 flex-none cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-faint"
                >
                  <X size={18} weight="bold" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              push(line);
            }}
            className="flex min-h-[58px] items-center gap-2 pr-2 pl-4"
          >
            <input
              type="text"
              aria-label="Додати продукт"
              placeholder="сметана 200 г"
              value={line}
              maxLength={80}
              onChange={(e) => setLine(e.target.value)}
              className="box-border w-full min-w-0 rounded-md border-0 bg-transparent p-0 text-[17px] leading-[22px] text-ink outline-offset-4 outline-faint placeholder:text-muted"
            />
            <button
              type="submit"
              aria-label="Додати продукт"
              className={`flex size-11 flex-none cursor-pointer items-center justify-center rounded-full border-0 p-0 ${line.trim() ? "bg-ink text-inv" : "bg-fill text-faint"}`}
            >
              <ArrowUp size={20} weight="bold" aria-hidden="true" />
            </button>
          </form>
        </div>
        {often.length > 0 && (
          <ChipRow>
            {often.map((t) => (
              <Chip key={t} suggestion icon={<ProductPicture src={pictureOf(t)} size={24} />} onClick={() => push(t)}>
                {t}
              </Chip>
            ))}
          </ChipRow>
        )}
      </section>

      <section className="flex flex-col gap-2.5">
        <h2 className="t-2 m-0 px-1 text-ink">Кроки</h2>
        <div className="flex-none overflow-hidden rounded-[22px] bg-surface px-4 py-3.5">
          <textarea
            aria-label="Кроки"
            placeholder="Пиши як є, кожен крок з нового рядка"
            value={steps}
            maxLength={5000}
            onChange={(e) => setSteps(e.target.value)}
            className="box-border block h-24 w-full min-w-0 resize-none rounded-md border-0 bg-transparent p-0 text-[17px] leading-6 text-ink outline-offset-4 outline-faint placeholder:text-muted"
          />
        </div>
      </section>
    </Sheet>
  );
}

/** «Вставити посилання»: забираємо рецепт зі сторінки; розмітки немає — чесно кажемо й пропонуємо заповнити самому. */
export function LinkSheet({
  spaceId,
  onClose,
  onDraft,
}: {
  spaceId: string;
  onClose: () => void;
  onDraft: (start: RecipeStart) => void;
}) {
  const [url, setUrl] = useState("");
  const [empty, setEmpty] = useState(false);
  const read = useMutation({
    mutationFn: () =>
      api<{ found: false } | { found: true; draft: RecipeDraft }>(`/spaces/${spaceId}/recipes/import`, {
        method: "POST",
        body: JSON.stringify({ url: url.trim() }),
      }),
    onSuccess: (result) => {
      if (!result.found) return setEmpty(true);
      const d = result.draft;
      onDraft({
        title: d.title,
        minutes: d.minutes,
        servings: d.servings,
        ingredients: d.ingredients,
        steps: d.steps,
        cover: d.cover && d.coverUrl ? { name: d.cover, url: d.coverUrl } : null,
        sourceUrl: d.sourceUrl,
      });
    },
    onError: () => setEmpty(true),
  });
  const link = /^https?:\/\/\S+\.\S+/i.test(url.trim());

  return (
    <Sheet
      title="Новий рецепт"
      onCancel={onClose}
      fit
      footer={
        empty ? (
          <Button size="lg" className="w-full" onClick={() => onDraft({ sourceUrl: link ? url.trim() : null })}>
            Заповнити самому
          </Button>
        ) : (
          <Button size="lg" className="w-full" disabled={!link || read.isPending} onClick={() => read.mutate()}>
            {read.isPending ? "Забираємо…" : "Забрати рецепт"}
          </Button>
        )
      }
    >
      <Field
        label="Посилання на рецепт"
        type="url"
        inputMode="url"
        placeholder="https://"
        value={url}
        autoFocus
        onChange={(e) => {
          setUrl(e.target.value);
          setEmpty(false);
        }}
      />
      {empty && (
        <p className="t-sub m-0 px-1">На цій сторінці не знайшли рецепта. Заповни його сам, а посилання збережемо поруч.</p>
      )}
    </Sheet>
  );
}
