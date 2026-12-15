"use client";

import { ArrowSquareOut, EyeSlash, LinkSimple } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { use, useCallback, useEffect, useState } from "react";
import { openLink, showBackButton } from "@/telegram";
import { Avatar } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Skeleton } from "@/ui/skeleton";
import { Toast } from "@/ui/toast";
import { useCurrentSpaceId, useSpace, useWishes } from "../../_client/data";
import { byGender } from "../../_client/people";
import { WishForm, WishImage, hostOf, useGift } from "../../_screens/wishes";

export default function WishPage({ params }: { params: Promise<{ wishId: string }> }) {
  const { wishId } = use(params);
  const router = useRouter();
  const spaceId = useCurrentSpaceId();
  const space = useSpace(spaceId);
  const board = useWishes(spaceId);
  const gift = useGift(spaceId);
  const [editing, setEditing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const closeToast = useCallback(() => setToast(null), []);
  const closeForm = useCallback(() => setEditing(false), []);

  const mine = board.data?.mine.find((w) => w.id === wishId);
  const theirs = board.data?.theirs.find((w) => w.id === wishId);
  const wish = mine ?? theirs;
  // «Назад» веде у вішліст тієї людини, чиє це бажання.
  const ownerTab = mine ? "mine" : (theirs?.ownerId ?? "");
  useEffect(() => showBackButton(() => router.push(ownerTab ? `/wishes?who=${ownerTab}` : "/wishes")), [router, ownerTab]);

  const members = space.data?.members ?? [];
  const me = members.find((m) => m.isMe);
  const owner = theirs ? members.find((m) => m.id === theirs.ownerId) : undefined;
  const giver = theirs?.giverId ? members.find((m) => m.id === theirs.giverId) : undefined;
  const mineGift = !!giver && giver.id === me?.id;

  if (board.data && space.data && !wish) {
    return (
      <main className="flex min-h-dvh flex-col gap-3 px-5" style={{ paddingTop: "calc(68px + var(--inset-top))" }}>
        <h2 className="t-2 m-0">Цього бажання вже немає</h2>
      </main>
    );
  }
  if (!wish || !space.data || !spaceId) {
    return (
      <div className="flex min-h-dvh flex-col gap-4">
        <Skeleton className="h-[334px] rounded-none" />
        <div className="flex flex-col gap-3 px-4">
          <Skeleton className="h-9 w-2/3 rounded-[12px]" />
          <Skeleton className="h-[60px] rounded-[22px]" />
        </div>
      </div>
    );
  }

  const ownerName = owner?.displayName ?? "";
  const note = mine
    ? "Може, хтось уже щось готує. Ми не скажемо."
    : mineGift
      ? `Решта бачить, що даруєш ти. ${ownerName} ні.`
      : giver
        ? `${ownerName} не бачить, хто дарує`
        : `${ownerName} не побачить, що ти ${byGender(me?.displayName ?? "", "вибрав", "вибрала")}`;

  return (
    <div className="flex min-h-dvh flex-col bg-ground text-ink">
      <WishImage
        src={wish.image}
        giver={giver?.plaid ?? null}
        ribbon={64}
        photo={230}
        icon={96}
        className="flex-none"
        // Висота фото як у макеті: 392 разом зі смугою Telegram згори.
        style={{ height: "calc(334px + var(--inset-top))", paddingTop: "var(--inset-top)" }}
      />

      <main className="flex flex-1 flex-col gap-[18px] px-4 pt-[22px] pb-4">
        <div className="px-1">
          {owner && (
            <div className="mb-1.5 flex items-center gap-2">
              <Avatar plaid={owner.plaid} name={owner.displayName} size={26} />
              <span className="text-[15px] leading-5 text-muted">хоче {owner.displayName}</span>
            </div>
          )}
          <h1 className="t-1 m-0">{wish.title}</h1>
          {wish.price && <p className="m-0 mt-1 text-[15px] leading-5 text-muted">близько {wish.price}</p>}
        </div>

        {wish.note && <p className="m-0 self-start rounded-[6px_20px_20px_20px] bg-surface px-4 py-3 text-[17px] leading-[23px] whitespace-pre-line">{wish.note}</p>}

        {wish.url && (
          <button
            type="button"
            onClick={() => openLink(wish.url!)}
            className="flex min-h-[60px] flex-none cursor-pointer items-center gap-3 rounded-[22px] border-0 bg-surface px-4 text-left text-ink"
          >
            <LinkSimple size={24} className="flex-none" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block text-[17px] leading-[22px] font-semibold">Відкрити в магазині</span>
              <span className="block truncate text-[13px] leading-[18px] text-muted">{hostOf(wish.url)}</span>
            </span>
            <ArrowSquareOut size={22} className="flex-none text-muted" aria-hidden="true" />
          </button>
        )}
      </main>

      <div className="sticky bottom-0 flex flex-none flex-col gap-2.5 bg-ground px-4 pt-1.5" style={{ paddingBottom: "calc(30px + var(--inset-bottom))" }}>
        <p className="m-0 flex items-center justify-center gap-2 text-center text-[15px] leading-5 text-muted">
          <EyeSlash size={20} className="flex-none" aria-hidden="true" />
          {note}
        </p>
        {mine ? (
          <Button variant="secondary" size="lg" className="w-full" onClick={() => setEditing(true)}>
            Змінити
          </Button>
        ) : giver && !mineGift ? (
          <p className="m-0 flex min-h-[54px] items-center justify-center text-[17px] font-semibold">Дарує {giver.displayName}</p>
        ) : (
          <Button
            variant={mineGift ? "secondary" : "primary"}
            size="lg"
            className="w-full"
            aria-pressed={mineGift}
            disabled={gift.give.isPending || gift.drop.isPending}
            onClick={() =>
              mineGift
                ? gift.drop.mutate(wish.id, { onError: () => setToast("Не вийшло. Спробуй ще раз") })
                : gift.give.mutate(wish.id, {
                    onSuccess: ({ giverId }) => {
                      if (giverId !== me?.id) setToast(`Уже дарує ${members.find((m) => m.id === giverId)?.displayName ?? ""}`);
                    },
                    onError: () => setToast("Не вийшло. Спробуй ще раз"),
                  })
            }
          >
            {mineGift ? byGender(me?.displayName ?? "", "Передумав дарувати", "Передумала дарувати") : "Подарую"}
          </Button>
        )}
      </div>

      {editing && mine && <WishForm spaceId={spaceId} wish={mine} onClose={closeForm} onDeleted={() => router.push("/wishes?who=mine")} onProblem={setToast} />}
      {toast && <Toast text={toast} onClose={closeToast} />}
    </div>
  );
}
