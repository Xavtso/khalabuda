"use client";

import { EyeSlash, Plus } from "@phosphor-icons/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useState } from "react";
import { wishSubtitle } from "@/domain/wishes/text";
import { IconButton } from "@/ui/button";
import { Skeleton } from "@/ui/skeleton";
import { TabBar } from "@/ui/tabs";
import { Toast } from "@/ui/toast";
import { useCurrentSpaceId, useSpace, useWishes, type SpaceView, type TheirWish, type WishView } from "../_client/data";
import { genitive } from "../_client/people";
import { WishForm, WishImage, useGift } from "../_screens/wishes";

type Member = SpaceView["members"][number];

export default function WishesPage() {
  return (
    <Suspense>
      <WishesScreen />
    </Suspense>
  );
}

function WishesScreen() {
  const search = useSearchParams();
  const router = useRouter();
  const spaceId = useCurrentSpaceId();
  const space = useSpace(spaceId);
  const board = useWishes(spaceId);
  const gift = useGift(spaceId);
  const [adding, setAdding] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const closeToast = useCallback(() => setToast(null), []);
  const closeForm = useCallback(() => setAdding(false), []);

  const members = space.data?.members ?? [];
  const others = members.filter((m) => !m.isMe);
  const asked = search.get("who");
  // Спершу чужі вішлісти: сюди частіше заходять вибрати подарунок, ніж дописати своє.
  const who = asked === "mine" || others.some((m) => m.id === asked) ? asked! : (others[0]?.id ?? "mine");
  const owner = others.find((m) => m.id === who) ?? null;
  const me = members.find((m) => m.isMe);
  const nameOf = (id: string) => members.find((m) => m.id === id)?.displayName ?? "";

  const give = (wish: TheirWish) =>
    gift.give.mutate(wish.id, {
      onSuccess: ({ giverId }) => {
        if (giverId !== me?.id) setToast(`Уже дарує ${nameOf(giverId)}`);
      },
      onError: () => setToast("Не вийшло. Спробуй ще раз"),
    });

  const wishes: (WishView | TheirWish)[] = owner ? (board.data?.theirs.filter((w) => w.ownerId === owner.id) ?? []) : (board.data?.mine ?? []);

  return (
    <div className="relative flex min-h-dvh flex-col">
      <header className="flex min-h-11 flex-none items-center justify-between gap-3 px-5 pb-3" style={{ paddingTop: "calc(12px + var(--inset-top))" }}>
        <h1 className="t-large m-0 text-ink">Вішліст</h1>
        <IconButton label="Додати своє бажання" disabled={!spaceId} onClick={() => setAdding(true)}>
          <Plus size={22} weight="bold" aria-hidden="true" />
        </IconButton>
      </header>

      {others.length > 0 && (
        <nav aria-label="Чий вішліст" className="mx-4 mb-3.5 flex flex-none rounded-[25px] bg-fill p-[3px]">
          {[...others.map((m) => ({ key: m.id, label: genitive(m.displayName) })), { key: "mine", label: "Мої" }].map((tab) => (
            <button
              key={tab.key}
              type="button"
              aria-current={tab.key === who ? "page" : undefined}
              onClick={() => router.replace(`/wishes?who=${tab.key}`)}
              className={`min-h-11 min-w-0 flex-1 cursor-pointer truncate rounded-[22px] border-0 px-2 text-[15px] font-semibold ${tab.key === who ? "bg-segsel text-ink" : "bg-transparent text-muted"}`}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      )}

      <main className="flex flex-1 flex-col gap-4 px-4" style={{ paddingBottom: "calc(120px + var(--inset-bottom))" }}>
        <p className="m-0 flex items-center gap-2 px-1 text-[15px] leading-5 text-muted">
          <EyeSlash size={20} className="flex-none" aria-hidden="true" />
          {owner ? `${owner.displayName} не бачить, хто що дарує` : "Може, хтось уже щось готує. Ми не скажемо."}
        </p>

        {!board.data ? (
          <div className="grid grid-cols-2 gap-x-3 gap-y-[22px]">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-[150px] rounded-[24px]" />
            ))}
          </div>
        ) : (
          <>
            {wishes.length === 0 && <p className="t-sub m-0 px-1">{owner ? `${owner.displayName} ще думає` : "Напиши, чого хочеш"}</p>}
            <ul className="m-0 grid list-none grid-cols-2 gap-x-3 gap-y-[22px] p-0">
              {wishes.map((wish) => (
                <WishCard
                  key={wish.id}
                  wish={wish}
                  members={members}
                  me={me}
                  busy={gift.give.isPending || gift.drop.isPending}
                  onGive={give}
                  onDrop={(w) => gift.drop.mutate(w.id, { onError: () => setToast("Не вийшло. Спробуй ще раз") })}
                />
              ))}
              {!owner && (
                <li>
                  <button
                    type="button"
                    onClick={() => setAdding(true)}
                    disabled={!spaceId}
                    className="flex h-[150px] w-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[24px] border-0 bg-fill text-center text-[15px] leading-[19px] font-semibold text-ink"
                  >
                    <Plus size={28} aria-hidden="true" />
                    Додати бажання
                  </button>
                </li>
              )}
            </ul>
          </>
        )}
      </main>

      <TabBar />
      {adding && spaceId && <WishForm spaceId={spaceId} onClose={closeForm} onProblem={setToast} />}
      {toast && <Toast text={toast} onClose={closeToast} />}
    </div>
  );
}

function WishCard({
  wish,
  members,
  me,
  busy,
  onGive,
  onDrop,
}: {
  wish: WishView | TheirWish;
  members: Member[];
  me: Member | undefined;
  busy: boolean;
  onGive: (wish: TheirWish) => void;
  onDrop: (wish: TheirWish) => void;
}) {
  const theirs = "giverId" in wish ? wish : null;
  const giver = theirs?.giverId ? members.find((m) => m.id === theirs.giverId) : undefined;
  const mineGift = !!giver && giver.id === me?.id;
  const sub = wishSubtitle(wish.note);

  return (
    <li className="flex flex-col gap-2">
      <Link href={`/wishes/${wish.id}`} className="flex flex-1 flex-col gap-2 no-underline">
        <WishImage src={wish.image} giver={giver?.plaid ?? null} className="h-[150px] rounded-[24px]" />
        <div className="flex-1 px-1">
          <h2 className="t-head m-0 text-ink">{wish.title}</h2>
          {sub && <p className="m-0 text-[15px] leading-5 text-muted">{sub}</p>}
        </div>
      </Link>
      {theirs &&
        (giver && !mineGift ? (
          <p className="m-0 flex min-h-11 items-center px-1 text-[15px] font-semibold text-ink">Дарує {giver.displayName}</p>
        ) : (
          <button
            type="button"
            aria-pressed={mineGift}
            disabled={busy}
            onClick={() => (mineGift ? onDrop(theirs) : onGive(theirs))}
            className={`box-border flex min-h-11 cursor-pointer items-center justify-center rounded-[22px] border-0 px-[18px] text-[15px] leading-5 font-semibold whitespace-nowrap ${mineGift ? "bg-ink text-inv" : "bg-fill text-ink"}`}
          >
            {mineGift ? "Ти даруєш" : "Подарую"}
          </button>
        ))}
    </li>
  );
}
