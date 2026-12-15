"use client";

import { Basket, Camera } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { DETAILS_MAX, NAME_MAX } from "@/domain/products/amount";
import { normalizeName } from "@/domain/products/catalog";
import { Button } from "@/ui/button";
import { Chip, ChipRow, PillStepper, Segmented } from "@/ui/controls";
import { Sheet } from "@/ui/sheet";
import { api } from "../_client/api";
import { KINDS, daysText, fewerDays, isTracked, moreDays } from "../_client/kitchen-text";
import { useProductHints, type PantryView, type Place } from "../_client/data";
import { ProductPicture } from "./item-form";

const HINTS = 4;

/**
 * «Покласти вдома»: один продукт без чека. Термін показуємо такий, який буде:
 * свій для продукту, типовий для його типу, або «не стежимо» (морозилка, крупи, невідоме).
 */
export function ProductForm({
  spaceId,
  pantry,
  onClose,
  onProblem,
}: {
  spaceId: string;
  pantry: PantryView;
  onClose: () => void;
  onProblem: (text: string) => void;
}) {
  const client = useQueryClient();
  const hints = useProductHints(spaceId);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [place, setPlace] = useState<Place | null>(null);
  const [level, setLevel] = useState<"HAVE" | "LOW">("HAVE");
  const [eat, setEat] = useState<number | null>(null);
  const [photo, setPhoto] = useState<{ name: string; url: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const food = (hints.data ?? []).filter((h) => h.kind !== "NOT_FOOD");
  const typed = normalizeName(name);
  const exact = food.find((h) => normalizeName(h.name) === typed);
  const suggestions = typed && !exact ? food.filter((h) => normalizeName(h.name).startsWith(typed)).slice(0, HINTS) : [];
  const where: Place = place ?? exact?.place ?? "FRIDGE";
  const cold = where === "FREEZER";
  const own = pantry.eatDays.find((e) => normalizeName(e.name) === typed)?.days ?? null;
  const kind = exact?.kind;
  const typical = isTracked(kind) ? pantry.kindDays[kind] : 0;
  const auto = cold ? 0 : (own ?? typical);
  const shown = eat ?? auto;
  const why =
    eat !== null || (own !== null && !cold)
      ? "Твій термін для цього продукту"
      : cold
        ? "У морозилці не псується"
        : isTracked(kind)
          ? `${KINDS[kind].short}, типово`
          : exact
            ? "Не псується швидко"
            : "Не знаємо, постав сам";

  const reset = () => {
    setName("");
    setNote("");
    setLevel("HAVE");
    setEat(null);
    setPhoto(null);
  };

  // Змінна мутації — «Покласти й додати ще»: після збереження форма чиста, а не закрита.
  const put = useMutation<unknown, Error, boolean>({
    mutationFn: () =>
      api(`/spaces/${spaceId}/pantry`, {
        method: "POST",
        body: JSON.stringify({ name: name.trim(), place: where, level, eatDays: eat, note: note.trim() || null, photo: photo?.name ?? null }),
      }),
    onSuccess: async (_result, more) => {
      await client.invalidateQueries({ queryKey: [spaceId] });
      if (more) reset();
      else onClose();
    },
    onError: () => onProblem("Не вийшло покласти. Спробуй ще раз"),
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

  const picture = photo?.url ?? exact?.picture ?? null;
  const busy = !name.trim() || put.isPending || upload.isPending;

  return (
    <Sheet
      title="Покласти вдома"
      onCancel={onClose}
      footer={
        <div className="flex flex-col gap-2">
          <Button size="lg" className="w-full" disabled={busy} onClick={() => put.mutate(false)}>
            Покласти
          </Button>
          <Button variant="secondary" size="lg" className="w-full" disabled={busy} onClick={() => put.mutate(true)}>
            Покласти й додати ще
          </Button>
        </div>
      }
    >
      <div className="flex flex-none items-center gap-4 pt-1.5">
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
                setNote("");
              }}
            >
              {h.name}
            </Chip>
          ))}
        </ChipRow>
      )}

      <section className="flex flex-none flex-col gap-3">
        <h2 className="t-head m-0 px-1 text-ink">Де лежить</h2>
        <Segmented
          label="Де лежить"
          options={[
            { value: "FRIDGE", label: "Холодильник" },
            { value: "SHELF", label: "Шафа" },
            { value: "FREEZER", label: "Морозилка" },
          ]}
          value={where}
          onChange={setPlace}
        />
      </section>

      <section className="flex flex-none flex-col gap-3">
        <h2 className="t-head m-0 px-1 text-ink">Скільки лишилось</h2>
        <Segmented
          label="Скільки лишилось"
          options={[
            { value: "HAVE", label: "Є" },
            { value: "LOW", label: "Мало" },
          ]}
          value={level}
          onChange={setLevel}
        />
      </section>

      <div className="flex min-h-[72px] flex-none items-center gap-3 rounded-[22px] bg-surface pr-3 pl-4">
        <span className="flex-1">
          <span className="block">Зʼїсти за</span>
          <span className="t-foot block">{why}</span>
        </span>
        <PillStepper
          text={shown ? daysText(shown) : "не стежимо"}
          lessLabel="Менше днів"
          moreLabel="Більше днів"
          canLess={shown > 0}
          canMore={shown < 56}
          width={84}
          onLess={() => setEat(fewerDays(shown, 0))}
          onMore={() => setEat(moreDays(shown))}
        />
      </div>

      <div className="flex-none overflow-hidden rounded-[22px] bg-surface">
        <label className="flex items-start gap-2 px-4 pt-4 pb-3">
          <span className="w-[76px] flex-none text-[15px] leading-[22px] text-muted">Деталі</span>
          <textarea
            aria-label="Деталі"
            placeholder="Марка, від кого, чиє це"
            value={note}
            maxLength={DETAILS_MAX}
            onChange={(e) => setNote(e.target.value)}
            className="box-border block h-[46px] w-full min-w-0 resize-none rounded-md border-0 bg-transparent p-0 text-[17px] leading-[22px] text-ink outline-offset-4 outline-faint placeholder:text-muted"
          />
        </label>
      </div>
    </Sheet>
  );
}
