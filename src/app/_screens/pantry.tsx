"use client";

import { CaretRight, CheckCircle } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useCallback, useState } from "react";
import { Button } from "@/ui/button";
import { Skeleton } from "@/ui/skeleton";
import { TabBar } from "@/ui/tabs";
import { Toast } from "@/ui/toast";
import { api } from "../_client/api";
import { PLACE_NAMES } from "../_client/kitchen-text";
import { usePantry, type LevelsResult, type PantryProduct, type StockLevel } from "../_client/data";
import { ProductPicture } from "./item-form";

/**
 * «Запаси»: «Зʼїсти першим», «Закінчується» і полиці.
 * Торкнувся продуктів — знизу замість вкладок «Є / Мало / Закінчилось» для всіх вибраних.
 */
export function PantryPane({ spaceId }: { spaceId: string | undefined }) {
  const pantry = usePantry(spaceId);
  const client = useQueryClient();
  const [picked, setPicked] = useState<string[]>([]);
  const [toast, setToast] = useState<{ text: string; undo?: Omit<LevelsResult, "names"> } | null>(null);
  const closeToast = useCallback(() => setToast(null), []);
  const data = pantry.data;

  const refresh = () => client.invalidateQueries({ queryKey: [spaceId] });

  const levels = useMutation({
    mutationFn: (level: StockLevel) =>
      api<LevelsResult>(`/spaces/${spaceId}/pantry`, { method: "PATCH", body: JSON.stringify({ productIds: picked, level }) }),
    onSuccess: (result, level) => {
      setPicked([]);
      if (level === "OUT") setToast({ text: `${result.names.join(", ")}: уже в покупках`, undo: { before: result.before, added: result.added } });
    },
    onError: () => setToast({ text: "Не вийшло зберегти. Спробуй ще раз" }),
    onSettled: refresh,
  });

  const undo = useMutation({
    mutationFn: (body: Omit<LevelsResult, "names">) => api(`/spaces/${spaceId}/pantry/undo`, { method: "POST", body: JSON.stringify(body) }),
    onError: () => setToast({ text: "Не вийшло повернути" }),
    onSettled: refresh,
  });

  const buyLow = useMutation({
    mutationFn: () => api(`/spaces/${spaceId}/pantry/low`, { method: "POST" }),
    onError: () => setToast({ text: "Не вийшло додати. Спробуй ще раз" }),
    onSettled: refresh,
  });

  const all = data?.shelves.flatMap((s) => s.items) ?? [];
  const toggle = (id: string) => {
    setToast(null);
    setPicked((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));
  };
  const pickedName = picked.length === 1 ? all.find((p) => p.productId === picked[0])?.name : `Вибрано: ${picked.length}`;

  return (
    <>
      <main className="flex flex-1 flex-col gap-[22px] px-4" style={{ paddingBottom: "calc(130px + var(--inset-bottom))" }}>
        {!data ? (
          <Skeleton className="h-[300px] rounded-[22px]" />
        ) : (
          <>
            <section className="flex flex-none flex-col gap-2.5">
              <div className="flex items-center justify-between px-1">
                <h2 className="t-head m-0 text-ink">Зʼїсти першим</h2>
                <Link href="/kitchen/shelf-life" className="-my-[11px] flex min-h-11 items-center gap-1 text-[15px] text-muted no-underline">
                  Терміни
                  <CaretRight size={15} weight="bold" aria-hidden="true" />
                </Link>
              </div>
              {data.soon.length > 0 && (
                <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
                  {data.soon.map((s) => (
                    <div key={s.productId} className="flex min-h-[60px] flex-none items-center gap-2.5 rounded-[20px] bg-surface pr-4 pl-2.5">
                      <ProductPicture src={s.picture} size={38} />
                      <span className="whitespace-nowrap">
                        <span className="block text-[15px] leading-[19px] font-semibold">{s.name}</span>
                        <span className={`block text-[13px] leading-[18px] ${s.urgent ? "text-miss" : "text-muted"}`}>{s.label}</span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {data.low.length > 0 && (
              <section className="flex flex-none items-center gap-2.5 rounded-[22px] bg-missbg py-3 pr-3 pl-4">
                <div className="min-w-0 flex-1">
                  <h2 className="t-head m-0 text-miss">Закінчується</h2>
                  <p className="m-0 truncate text-[15px] leading-5 text-miss">{data.low.map((p) => p.name).join(", ")}</p>
                </div>
                <button
                  type="button"
                  disabled={data.lowListed || buyLow.isPending}
                  onClick={() => buyLow.mutate()}
                  className="box-border flex min-h-11 flex-none cursor-pointer items-center justify-center rounded-[22px] border-0 bg-miss px-[18px] text-[15px] leading-5 font-semibold whitespace-nowrap text-inv disabled:cursor-default"
                >
                  {data.lowListed ? "У списку" : "У покупки"}
                </button>
              </section>
            )}

            {data.shelves.length === 0 && (
              <p className="t-sub m-0 p-6 text-center">Поки порожньо. Купуй за списком, і воно зʼявиться саме</p>
            )}

            {data.shelves.map((shelf) => (
              <section key={shelf.place} className="flex flex-col gap-1.5">
                <h2 className="t-head m-0 px-1 text-ink">{PLACE_NAMES[shelf.place]}</h2>
                <ul
                  className="m-0 grid list-none grid-cols-4 gap-x-1 p-0"
                  style={{ background: "repeating-linear-gradient(transparent 0 64px, var(--fill) 64px 70px, transparent 70px 104px)" }}
                >
                  {shelf.items.map((p) => (
                    <ShelfItem key={p.productId} product={p} picked={picked.includes(p.productId)} onToggle={() => toggle(p.productId)} />
                  ))}
                </ul>
              </section>
            ))}
          </>
        )}
      </main>

      {picked.length === 0 ? (
        <TabBar />
      ) : (
        <div
          className="fixed inset-x-4 z-[6] flex flex-col gap-3 rounded-[30px] bg-bar px-2 pt-3.5 pb-2 shadow-[0_6px_24px_color-mix(in_srgb,var(--shade)_20%,transparent)]"
          style={{ bottom: "calc(22px + var(--inset-bottom))" }}
        >
          <div className="flex items-center justify-between px-3">
            <span className="t-head text-ink">{pickedName}</span>
            <button type="button" onClick={() => setPicked([])} className="min-h-7 cursor-pointer border-0 bg-transparent p-0 text-[17px] text-muted">
              Скасувати
            </button>
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1 px-0!" disabled={levels.isPending} onClick={() => levels.mutate("HAVE")}>
              Є
            </Button>
            <Button variant="secondary" className="flex-1 px-0!" disabled={levels.isPending} onClick={() => levels.mutate("LOW")}>
              Мало
            </Button>
            <Button className="flex-[1.5] px-0!" disabled={levels.isPending} onClick={() => levels.mutate("OUT")}>
              Закінчилось
            </Button>
          </div>
        </div>
      )}

      {toast && (
        <Toast
          text={toast.text}
          onUndo={toast.undo ? () => undo.mutate(toast.undo!) : undefined}
          onClose={closeToast}
        />
      )}
    </>
  );
}

/** Продукт на полиці: картинка з тінню, «мало» в кутку, вибраний — на білому з галочкою. */
function ShelfItem({ product, picked, onToggle }: { product: PantryProduct; picked: boolean; onToggle: () => void }) {
  return (
    <li className="flex flex-col">
      <button
        type="button"
        aria-pressed={picked}
        onClick={onToggle}
        className={`relative flex cursor-pointer flex-col items-center rounded-[18px] border-0 px-0 pt-2.5 pb-0 text-ink ${picked ? "bg-surface" : "bg-transparent"}`}
      >
        <span className="flex size-[52px] items-center justify-center" style={{ filter: "drop-shadow(0 3px 3px color-mix(in srgb, var(--shade) 18%, transparent))" }}>
          <ProductPicture src={product.picture} size={52} />
        </span>
        {product.level === "LOW" && (
          <span className="absolute top-1.5 right-1.5 h-5 rounded-[10px] bg-miss px-2 text-[12px] leading-5 font-[650] text-inv">мало</span>
        )}
        {picked && (
          <span className="absolute top-1.5 left-1.5 flex rounded-full bg-surface text-ink">
            <CheckCircle size={24} weight="fill" aria-hidden="true" />
          </span>
        )}
        <span className="max-w-full truncate px-1 pt-3.5 pb-2.5 text-[14px] leading-[18px]">{product.name}</span>
      </button>
    </li>
  );
}
