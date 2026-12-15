"use client";

import { Basket, Camera } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { AMOUNT_MAX, BRAND_MAX, DETAILS_MAX, NAME_MAX, UNITS, itemDetails, unitForm, type Unit } from "@/domain/products/amount";
import { normalizeName } from "@/domain/products/catalog";
import { Button } from "@/ui/button";
import { Chip, ChipRow, Segmented, Stepper } from "@/ui/controls";
import { Sheet } from "@/ui/sheet";
import { api, ApiError } from "../_client/api";
import { useProductHints, type ItemInput, type ItemPriority, type ShoppingItemView } from "../_client/data";

const HINTS = 4;

/**
 * «Що купити» і «Змінити» (розділ 7 плану). Продукт, що вже чекає в списку, вдруге не додається:
 * сервер віддає наявний, і форма відкриває його через `onExisting`.
 */
export function ItemForm({
  spaceId,
  item,
  onClose,
  onExisting,
  onProblem,
}: {
  spaceId: string;
  item?: ShoppingItemView;
  onClose: () => void;
  onExisting: (id: string, name: string) => void;
  onProblem: (text: string) => void;
}) {
  const client = useQueryClient();
  const hints = useProductHints(spaceId);
  const [id] = useState(() => item?.id ?? crypto.randomUUID());
  const [name, setName] = useState(item?.name ?? "");
  const [count, setCount] = useState(item?.amount ?? 1);
  const [unit, setUnit] = useState<Unit | null>(item?.unit && (UNITS as readonly string[]).includes(item.unit) ? (item.unit as Unit) : null);
  const [details, setDetails] = useState(item?.details ?? "");
  const [brand, setBrand] = useState(item?.brand ?? "");
  const [priority, setPriority] = useState<ItemPriority>(item?.priority ?? "NEED");
  const [photo, setPhoto] = useState<{ name: string; url: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const typed = normalizeName(name);
  const exact = hints.data?.find((h) => normalizeName(h.name) === typed);
  const suggestions =
    typed && !exact ? (hints.data ?? []).filter((h) => normalizeName(h.name).startsWith(typed)).slice(0, HINTS) : [];
  const picture = photo?.url ?? exact?.picture ?? (item && normalizeName(item.name) === typed ? item.picture : null);

  // Одна штука без одиниці нічого не каже: кількість пишемо, лише коли її вибрали.
  const amount = unit || count > 1 ? count : null;
  const body: ItemInput = {
    name: name.trim(),
    amount,
    unit,
    details: details.trim() || null,
    brand: brand.trim() || null,
    priority,
    photo: photo?.name ?? null,
  };
  const line = [name.trim() || "Без назви", itemDetails(body)].filter(Boolean).join(", ");

  const done = async () => {
    await client.invalidateQueries({ queryKey: [spaceId, "shopping"] });
    await client.invalidateQueries({ queryKey: [spaceId, "products"] });
    onClose();
  };

  const save = useMutation({
    mutationFn: async () => {
      if (item) {
        await api(`/spaces/${spaceId}/shopping/${item.id}`, { method: "PATCH", body: JSON.stringify(body) });
        return null;
      }
      return api<{ id: string; existed: boolean; name: string }>(`/spaces/${spaceId}/shopping`, { method: "POST", body: JSON.stringify({ id, ...body }) });
    },
    onSuccess: async (result) => {
      await done();
      if (result?.existed) onExisting(result.id, result.name);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409) onProblem(`«${body.name}» уже є в списку`);
      else onProblem("Не вийшло зберегти. Спробуй ще раз");
    },
  });

  const remove = useMutation({
    mutationFn: () => api(`/spaces/${spaceId}/shopping/${id}`, { method: "DELETE" }),
    onSuccess: done,
    onError: () => onProblem("Не вийшло видалити. Спробуй ще раз"),
  });

  const upload = useMutation({
    mutationFn: (picked: File) => {
      const form = new FormData();
      form.append("photo", picked);
      return api<{ photo: string; url: string }>(`/spaces/${spaceId}/photos`, { method: "POST", body: form });
    },
    onSuccess: (result) => setPhoto({ name: result.photo, url: result.url }),
    onError: () => onProblem("Фото не вийшло завантажити"),
  });

  return (
    <Sheet
      title={item ? "Змінити" : "Що купити"}
      onCancel={onClose}
      footer={
        <div className="flex flex-col gap-2">
          <Button size="lg" className="w-full" disabled={!name.trim() || save.isPending || upload.isPending} onClick={() => save.mutate()}>
            {item ? "Зберегти" : "Додати в покупки"}
          </Button>
          {item && (
            <Button variant="danger" size="lg" className="w-full" disabled={remove.isPending} onClick={() => remove.mutate()}>
              Видалити
            </Button>
          )}
        </div>
      }
    >
      <div className="flex flex-none items-center gap-4">
        <button
          type="button"
          aria-label="Додати фото продукту"
          onClick={() => file.current?.click()}
          disabled={upload.isPending}
          className={`relative flex size-24 flex-none cursor-pointer items-center justify-center rounded-[26px] border-0 bg-surface p-0 ${upload.isPending ? "opacity-50" : ""}`}
        >
          {picture ? (
            // eslint-disable-next-line @next/next/no-img-element -- підписане посилання на своє фото, next/image його не оптимізує
            <img src={picture} alt="" className={photo || picture.startsWith("/files/") ? "size-24 rounded-[26px] object-cover" : "size-[68px]"} />
          ) : (
            <Basket size={40} className="text-faint" aria-hidden="true" />
          )}
          <span className="absolute -right-1.5 -bottom-1.5 flex size-9 items-center justify-center rounded-full bg-ink text-inv shadow-[0_0_0_3px_var(--ground)]">
            <Camera size={20} aria-hidden="true" />
          </span>
        </button>
        <input
          ref={file}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const picked = e.target.files?.[0];
            if (picked) upload.mutate(picked);
            e.target.value = "";
          }}
        />
        <input
          type="text"
          aria-label="Назва"
          placeholder="Назва"
          value={name}
          maxLength={NAME_MAX}
          onChange={(e) => setName(e.target.value)}
          className="box-border w-full min-w-0 rounded-md border-0 bg-transparent p-0 text-[30px] leading-[38px] font-[750] tracking-[-0.015em] text-ink outline-offset-4 outline-faint placeholder:text-muted"
        />
      </div>

      {suggestions.length > 0 && (
        <ChipRow>
          {suggestions.map((h) => (
            <Chip
              key={h.name}
              suggestion
              icon={<ProductPicture src={h.picture} size={24} />}
              onClick={() => {
                setName(h.name);
                setDetails("");
                setBrand("");
              }}
            >
              {h.name}
            </Chip>
          ))}
        </ChipRow>
      )}

      <section className="flex flex-none flex-col gap-3">
        <h2 className="t-head m-0 px-1 text-ink">Скільки</h2>
        <div className="flex items-center gap-2">
          <Stepper value={count} onChange={setCount} max={AMOUNT_MAX} />
          <div className="no-scrollbar -mr-4 flex min-w-0 flex-1 gap-1.5 overflow-x-auto pr-4">
            {UNITS.map((u) => (
              <Chip key={u} selected={unit === u} onClick={() => setUnit(unit === u ? null : u)}>
                {unitForm(u, count)}
              </Chip>
            ))}
          </div>
        </div>
      </section>

      <div className="flex-none overflow-hidden rounded-[22px] bg-surface">
        <label className="flex items-start gap-2 px-4 pt-4 pb-3 shadow-[0_1px_0_var(--line)]">
          <span className="w-[76px] flex-none text-[15px] leading-[22px] text-muted">Деталі</span>
          <textarea
            aria-label="Деталі"
            placeholder="Жирність, вага, смак"
            value={details}
            maxLength={DETAILS_MAX}
            onChange={(e) => setDetails(e.target.value)}
            className="box-border block h-[46px] w-full min-w-0 resize-none rounded-md border-0 bg-transparent p-0 text-[17px] leading-[22px] text-ink outline-offset-4 outline-faint placeholder:text-muted"
          />
        </label>
        <label className="flex min-h-14 items-center gap-2 px-4">
          <span className="w-[76px] flex-none text-[15px] leading-[22px] text-muted">Марка</span>
          <input
            type="text"
            aria-label="Марка"
            placeholder="Якщо важлива"
            value={brand}
            maxLength={BRAND_MAX}
            onChange={(e) => setBrand(e.target.value)}
            className="box-border w-full min-w-0 rounded-md border-0 bg-transparent p-0 text-[17px] leading-[22px] text-ink outline-offset-4 outline-faint placeholder:text-muted"
          />
        </label>
      </div>

      <Segmented
        label="Наскільки треба"
        options={[
          { value: "NEED", label: "Треба" },
          { value: "WANT", label: "Хочеться" },
        ]}
        value={priority}
        onChange={setPriority}
      />

      <p className="m-0 px-1 text-[15px] leading-5 text-muted">
        У списку буде: <span className="font-semibold text-ink">{line}</span>
      </p>
    </Sheet>
  );
}

/** Картинка продукту або кошик на --fill, коли картинки немає (розділ 7 плану). */
export function ProductPicture({ src, size, dim }: { src: string | null; size: number; dim?: boolean }) {
  const style = { width: size, height: size, opacity: dim ? 0.45 : 1 };
  if (!src) {
    return (
      <span aria-hidden="true" className="flex flex-none items-center justify-center rounded-[10px] bg-fill text-muted" style={style}>
        <Basket size={Math.round(size * 0.6)} />
      </span>
    );
  }
  const own = src.startsWith("/files/");
  // eslint-disable-next-line @next/next/no-img-element -- картинки маленькі й уже в webp; свої фото підписані й живуть добу
  return <img src={src} alt="" className={`flex-none ${own ? "rounded-[10px] object-cover" : ""}`} style={style} />;
}
