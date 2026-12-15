"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { PillStepper } from "@/ui/controls";
import { Screen } from "@/ui/screen";
import { SkeletonRows } from "@/ui/skeleton";
import { api } from "../../_client/api";
import { useCurrentSpaceId, useShelfLife, type TrackedKind } from "../../_client/data";
import { KINDS, daysText, fewerDays, moreDays } from "../../_client/kitchen-text";

const UNTRACKED = [
  { name: "крупи", picture: "rice" },
  { name: "макарони", picture: "pasta" },
  { name: "сіль", picture: "salt" },
  { name: "мед", picture: "honey" },
  { name: "заморозка", picture: "icecream" },
];

/** «Терміни продуктів»: скільки днів кожен тип живе в цій халабуді. */
export default function ShelfLifePage() {
  const router = useRouter();
  const spaceId = useCurrentSpaceId();
  const shelf = useShelfLife(spaceId);
  const client = useQueryClient();
  // Сюди ведуть і «Терміни» в запасах, і «Звʼязки» в налаштуваннях: «Назад» повертає туди, звідки прийшли.
  const back = useCallback(
    () => router.push(new URLSearchParams(window.location.search).get("from") === "settings" ? "/settings" : "/kitchen?tab=pantry"),
    [router],
  );

  const set = useMutation({
    mutationFn: ({ kind, days }: { kind: TrackedKind; days: number }) =>
      api(`/spaces/${spaceId}/shelf-life`, { method: "PUT", body: JSON.stringify({ kind, days }) }),
    // Степер відповідає одразу, не чекаючи сервера: інакше швидкі натискання губляться.
    onMutate: ({ kind, days }) => {
      client.setQueryData<{ kinds: { kind: TrackedKind; days: number }[] }>([spaceId, "shelf-life"], (old) =>
        old ? { kinds: old.kinds.map((k) => (k.kind === kind ? { kind, days } : k)) } : old,
      );
    },
    onSettled: () => client.invalidateQueries({ queryKey: [spaceId] }),
  });

  return (
    <Screen title="Терміни продуктів" onBack={back}>
      <p className="t-sub m-0 -mt-[8px] px-1">Рахуємо від дня, коли продукт зʼявився вдома, і нагадуємо зʼїсти. Дата на упаковці завжди важливіша.</p>
      {!shelf.data ? (
        <SkeletonRows rows={8} />
      ) : (
        <ul className="m-0 flex-none list-none overflow-hidden rounded-[22px] bg-surface p-0">
          {shelf.data.kinds.map(({ kind, days }) => (
            <li key={kind} className="flex min-h-[66px] items-center gap-2.5 px-3 shadow-[0_1px_0_var(--line)]">
              {/* eslint-disable-next-line @next/next/no-img-element -- статична картинка з public/pictures */}
              <img src={`/pictures/${KINDS[kind].picture}.webp`} alt="" className="size-9 flex-none" />
              <span className="min-w-0 flex-1">
                <span className="block font-[550]">{KINDS[kind].title}</span>
                {KINDS[kind].note && <span className="t-foot block">{KINDS[kind].note}</span>}
              </span>
              <PillStepper
                text={daysText(days)}
                lessLabel="Менше"
                moreLabel="Більше"
                canLess={days > 1}
                canMore={days < 56}
                onLess={() => set.mutate({ kind, days: fewerDays(days, 1) })}
                onMore={() => set.mutate({ kind, days: moreDays(days) })}
              />
            </li>
          ))}
        </ul>
      )}
      <section className="flex flex-none flex-col gap-2.5">
        <h2 className="t-head m-0 px-1 text-ink">Не стежимо</h2>
        <div className="flex flex-none flex-wrap gap-x-[18px] gap-y-2.5 rounded-[22px] bg-surface px-4 py-3.5">
          {UNTRACKED.map((u) => (
            <span key={u.name} className="flex items-center gap-1.5 text-[15px] leading-5">
              {/* eslint-disable-next-line @next/next/no-img-element -- статична картинка з public/pictures */}
              <img src={`/pictures/${u.picture}.webp`} alt="" className="size-[26px] flex-none object-contain" />
              {u.name}
            </span>
          ))}
        </div>
      </section>
    </Screen>
  );
}
