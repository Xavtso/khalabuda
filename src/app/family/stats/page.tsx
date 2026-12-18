"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useState, type CSSProperties } from "react";
import { Avatar, plaidClass } from "@/ui/avatar";
import { ShareCanopy } from "@/ui/canopy";
import { Segmented } from "@/ui/controls";
import { Screen } from "@/ui/screen";
import { Skeleton } from "@/ui/skeleton";
import { TopPrize } from "@/ui/ticket";
import { useCurrentSpaceId, useSpace, useStats, type StatsMetric, type StatsPeriod, type StatsView } from "../../_client/data";

type Person = StatsView["people"][number];

const PERIODS: { value: StatsPeriod; label: string }[] = [
  { value: "week", label: "Тиждень" },
  { value: "month", label: "Місяць" },
  { value: "half", label: "Пів року" },
  { value: "year", label: "Рік" },
];

const METRICS: { key: StatsMetric; title: string; picture: string }[] = [
  { key: "shop", title: "Ходить у магазин", picture: "/pictures/cart.webp" },
  { key: "requests", title: "Виконує просьби", picture: "/pictures/broom.webp" },
  { key: "cooking", title: "Готує", picture: "/pictures/pan.webp" },
  { key: "plans", title: "Придумує спільні плани", picture: "/pictures/cal.webp" },
];

/** «1 справа», «3 справи», «5 справ». */
function plural(n: number, one: string, few: string, many: string): string {
  const d = n % 10;
  const h = n % 100;
  if (d === 1 && h !== 11) return `${n} ${one}`;
  if (d > 1 && d < 5 && (h < 12 || h > 14)) return `${n} ${few}`;
  return `${n} ${many}`;
}

/** «Оля і Тарас», «Оля, Ти і Соломія». */
function names(list: string[]): string {
  return list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} і ${list[list.length - 1]}`;
}

/** «Найчастіше ти», «Порівну: Оля і Ти». Поки ніхто нічого не зробив — підпису немає. */
function leader(people: Person[], key: StatsMetric): string | null {
  const max = Math.max(0, ...people.map((p) => p.counts[key]));
  if (!max) return null;
  const top = people.filter((p) => p.counts[key] === max);
  if (top.length === 1) return `Найчастіше ${top[0].isMe ? "ти" : top[0].name}`;
  return `Порівну: ${names(top.map((p) => (p.isMe ? "Ти" : p.name)))}`;
}

export default function Stats() {
  const router = useRouter();
  const spaceId = useCurrentSpaceId();
  const space = useSpace(spaceId);
  const [period, setPeriod] = useState<StatsPeriod>("week");
  const enabled = space.data?.space.statsEnabled;
  const stats = useStats(spaceId, period, enabled === true);
  const back = useCallback(() => router.push("/family"), [router]);

  // Статистику вимкнули, поки екран відкритий: її немає ні в кого, тож і тут.
  useEffect(() => {
    if (enabled === false) router.replace("/family");
  }, [enabled, router]);

  const data = stats.data;
  return (
    <Screen title="Хто скільки зробив" onBack={back}>
      <div className="-mt-1 flex flex-col gap-3.5">
        <div className="mb-0.5">
          <Segmented label="Період" options={PERIODS} value={period} onChange={setPeriod} />
        </div>
        {!data ? (
          <>
            <Skeleton className="h-[300px] rounded-[22px]" />
            <Skeleton className="h-[124px] rounded-[22px]" />
          </>
        ) : (
          <>
            <Summary data={data} />
            {METRICS.map((metric) => (
              <MetricCard key={metric.key} metric={metric} people={data.people} />
            ))}
            {data.prize && (
              <TopPrize picture="/pictures/lips.webp" prize={`${data.prize.text}, ${plural(data.prize.times, "раз", "рази", "разів")}`} />
            )}
          </>
        )}
      </div>
    </Screen>
  );
}

function Summary({ data }: { data: StatsView }) {
  const label = `Частки: ${data.people.map((p) => `${p.isMe ? "ти" : p.name} ${p.total}`).join(", ")}`;
  const columns = Math.min(Math.max(data.people.length, 1), 3);
  return (
    <section className="flex-none overflow-hidden rounded-[22px] bg-surface pb-[18px]">
      <ShareCanopy people={data.people} label={label} />
      <div className="px-[18px] pt-1.5">
        <p className="t-large m-0">{plural(data.total, "справа", "справи", "справ")}</p>
        <p className="t-sub m-0">ви зробили разом {data.title}</p>
        <div className="mt-4 grid gap-x-2 gap-y-3" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
          {data.people.map((p) => (
            <span key={p.id} className="flex min-w-0 items-center gap-2">
              <Avatar plaid={p.plaid} name={p.name} size={32} />
              <span className="min-w-0">
                <span className="block truncate text-[15px] leading-[18px] font-semibold">{p.isMe ? "Ти" : p.name}</span>
                <span className="t-foot block">{p.total}</span>
              </span>
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

function MetricCard({ metric, people }: { metric: (typeof METRICS)[number]; people: Person[] }) {
  const lead = leader(people, metric.key);
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="flex flex-none flex-col gap-3 overflow-hidden rounded-[22px] bg-surface px-4 pt-3.5 pb-4">
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- статична картинка з public/pictures */}
        <img src={metric.picture} alt="" className="size-[42px] flex-none" />
        <span className="min-w-0 flex-1">
          <h2 id={titleId} className="t-head m-0">{metric.title}</h2>
          {lead && <span className="t-sub block">{lead}</span>}
        </span>
      </div>
      <div className="flex gap-[3px]">
        {people.map((p) => {
          const n = p.counts[metric.key];
          return (
            <span
              key={p.id}
              role="img"
              aria-label={`${p.isMe ? "Ти" : p.name}: ${n}`}
              className={`${p.plaid ? plaidClass(p.plaid) : "bg-fill"} flex h-10 min-w-[34px] items-center justify-center rounded-[10px]`}
              style={{ flex: `${n} 1 0`, "--s": 0.6 } as CSSProperties}
            >
              <span aria-hidden="true" className="box-border h-6 min-w-[26px] rounded-xl bg-tag px-[7px] text-center text-[14px] leading-6 font-bold text-night">
                {n}
              </span>
            </span>
          );
        })}
      </div>
    </section>
  );
}
