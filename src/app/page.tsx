"use client";

import { formatDayTitle, DEFAULT_TIMEZONE } from "@/domain/time";
import { AvatarStack, type Plaid } from "@/ui/avatar";
import { Canopy } from "@/ui/canopy";
import { Card } from "@/ui/card";
import { Skeleton } from "@/ui/skeleton";
import { TabBar } from "@/ui/tabs";
import { useMe, useSpace } from "./_client/data";

// Поки людина ні в якій халабуді, її клаптик на канопі червоний, як перша клітинка.
const FIRST_PLAID: Plaid = "RED";

export default function Home() {
  const me = useMe();
  const spaceId = me.data?.spaces[0]?.id;
  const space = useSpace(spaceId);

  const timezone = space.data?.space.timezone ?? DEFAULT_TIMEZONE;
  const people = space.data
    ? space.data.members.map((m) => ({ plaid: m.plaid, name: m.displayName }))
    : me.data
      ? [{ plaid: FIRST_PLAID, name: me.data.user.displayName }]
      : [];
  const loading = me.isPending || (!!spaceId && space.isPending);

  return (
    <div className="relative flex min-h-dvh flex-col">
      <Canopy plaids={people.length ? people.map((p) => p.plaid) : [FIRST_PLAID]} />
      <main
        className="relative flex flex-1 flex-col gap-[26px] px-4"
        style={{ paddingTop: "calc(142px + var(--inset-top))", paddingBottom: "calc(120px + var(--inset-bottom))" }}
      >
        <div className="flex items-center justify-between px-1">
          <div>
            <h1 className="t-large m-0 text-ink">{space.data?.space.name ?? "Халабуда"}</h1>
            {/* «/» пререндериться під час збірки: дата звідти була б днем збірки, тож рахуємо її лише в браузері. */}
            <p className="t-sub m-0">{me.data ? formatDayTitle(new Date(), timezone) : " "}</p>
          </div>
          <div className="flex min-h-11 items-center gap-2.5">
            {loading ? <Skeleton className="size-9 rounded-full" /> : <AvatarStack people={people} />}
          </div>
        </div>

        {loading ? (
          <Skeleton className="-mt-2 h-[60px] rounded-[22px]" />
        ) : (
          <Card className="-mt-2 p-[18px]">
            <p className="t-head m-0">Сьогодні вільно</p>
          </Card>
        )}
      </main>
      <TabBar visible={["home"]} />
    </div>
  );
}
