"use client";

import { Gear } from "@phosphor-icons/react";
import Link from "next/link";
import { formatDayTitle } from "@/domain/time";
import { AvatarStack } from "@/ui/avatar";
import { Canopy } from "@/ui/canopy";
import { Card } from "@/ui/card";
import { Skeleton } from "@/ui/skeleton";
import { TabBar } from "@/ui/tabs";
import { useSpace } from "../_client/data";

/** «Дім» халабуди. */
export function HomeScreen({ spaceId }: { spaceId: string | undefined }) {
  const space = useSpace(spaceId);
  const data = space.data;
  const people = data?.members.map((m) => ({ plaid: m.plaid, name: m.displayName })) ?? [];

  return (
    <div className="relative flex min-h-dvh flex-col">
      <Canopy plaids={people.length ? people.map((p) => p.plaid) : ["RED"]} />
      <main
        className="relative flex flex-1 flex-col gap-[26px] px-4"
        style={{ paddingTop: "calc(142px + var(--inset-top))", paddingBottom: "calc(120px + var(--inset-bottom))" }}
      >
        <div className="flex items-center justify-between gap-3 px-1">
          <div className="min-w-0">
            <h1 className="t-large m-0 truncate text-ink">{data?.space.name ?? " "}</h1>
            {/* «/» пререндериться під час збірки: дата звідти була б днем збірки, тож рахуємо її лише в браузері. */}
            <p className="t-sub m-0">{data ? formatDayTitle(new Date(), data.space.timezone) : " "}</p>
          </div>
          <div className="flex min-h-11 flex-none items-center gap-2.5">
            {data ? (
              <Link href="/family" aria-label="Хто в халабуді" className="flex min-h-11 items-center">
                <AvatarStack people={people} />
              </Link>
            ) : (
              <Skeleton className="size-9 rounded-full" />
            )}
            <Link
              href="/settings"
              aria-label="Налаштування"
              className="flex size-11 flex-none items-center justify-center rounded-full bg-surface text-ink"
            >
              <Gear size={24} />
            </Link>
          </div>
        </div>

        {data ? (
          <Card className="-mt-2 p-[18px]">
            <p className="t-head m-0">Сьогодні вільно</p>
          </Card>
        ) : (
          <Skeleton className="-mt-2 h-[60px] rounded-[22px]" />
        )}
      </main>
      <TabBar visible={["home"]} />
    </div>
  );
}
