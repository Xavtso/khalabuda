"use client";

import { CheckCircle, CookingPot, Moped } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { dayWhen } from "@/domain/time";
import { Avatar, type Plaid } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Skeleton } from "@/ui/skeleton";
import { showBackButton } from "@/telegram";
import { api } from "../../_client/api";
import {
  useCurrentSpaceId,
  useHomeTasks,
  useMenu,
  useMenuWeek,
  useSpace,
  useWheel,
  type Meal,
  type SpaceView,
  type WheelSpinView,
} from "../../_client/data";
import { MEALS, MEAL_WHAT } from "../../_client/kitchen-text";
import { useMenuActions } from "../../_screens/menu";
import { TaskForm } from "../../_screens/task-form";

const SPIN_MS = 3800;
const R = 166;
const ORDER = "order";

export default function WheelPage() {
  return (
    <Suspense>
      <WheelScreen />
    </Suspense>
  );
}

function WheelScreen() {
  const router = useRouter();
  const search = useSearchParams();
  const spaceId = useCurrentSpaceId();
  const menu = useMenu(spaceId);
  const space = useSpace(spaceId);
  const meal = (MEALS as string[]).includes(search.get("meal") ?? "") ? (search.get("meal") as Meal) : "DINNER";
  const date = search.get("date") ?? menu.data?.today ?? "";
  const wheel = useWheel(spaceId, date, meal);
  const back = useCallback(() => router.push("/kitchen"), [router]);
  useEffect(() => showBackButton(back), [back]);

  if (!spaceId || !space.data || !menu.data || !wheel.data) {
    return (
      <div className="flex min-h-dvh flex-col items-center gap-6 px-4" style={{ paddingTop: "calc(68px + var(--inset-top))" }}>
        <Skeleton className="h-[52px] w-full rounded-[26px]" />
        <Skeleton className="size-[350px] rounded-full" />
      </div>
    );
  }
  return (
    <Wheel
      key={`${date}|${meal}`}
      spaceId={spaceId}
      date={date}
      today={menu.data.today}
      meal={meal}
      members={space.data.members}
      latest={wheel.data.latest}
      onDone={back}
    />
  );
}

type Slot = { key: string; name: string; plaid: Plaid | null };

/** Точка на краю кола: 0° вгорі, далі за годинниковою стрілкою. */
function point(deg: number): string {
  const r = ((deg - 90) * Math.PI) / 180;
  return `${(R * Math.cos(r)).toFixed(1)} ${(R * Math.sin(r)).toFixed(1)}`;
}

/** Поворот, за якого сектор i опиниться під стрілкою, з кількома повними обертами від поточного. */
function landOn(current: number, index: number, count: number, turns: number): number {
  const a = 360 / count;
  // Не точно в центр сектора, щоб колесо не виглядало підкрученим; межа сектора лишається далеко.
  const jitter = (((index * 37) % 10) / 10 - 0.5) * a * 0.6;
  const target = -((index + 0.5) * a) + jitter;
  return current + turns * 360 + ((((target - current) % 360) + 360) % 360);
}

function Wheel({
  spaceId,
  date,
  today,
  meal,
  members,
  latest,
  onDone,
}: {
  spaceId: string;
  date: string;
  today: string;
  meal: Meal;
  members: SpaceView["members"];
  latest: WheelSpinView | null;
  onDone: () => void;
}) {
  const client = useQueryClient();
  const actions = useMenuActions(spaceId);
  const home = useHomeTasks(spaceId);
  const week = useMenuWeek(spaceId, meal);
  const me = members.find((m) => m.isMe)!;
  const [on, setOn] = useState<string[]>(() =>
    latest ? [...latest.participantIds, ...(latest.includeOrder ? [ORDER] : [])] : members.map((m) => m.id),
  );
  const [attempt, setAttempt] = useState(latest?.attempt ?? 0);
  const [result, setResult] = useState<WheelSpinView | null>(latest);
  const [spinning, setSpinning] = useState(false);
  // Відкрили колесо, яке вже крутили: стрілка одразу на тому, що випало.
  const [deg, setDeg] = useState(() => {
    if (!latest) return 0;
    const keys = [...members.filter((m) => latest.participantIds.includes(m.id)).map((m) => m.id), ...(latest.includeOrder ? [ORDER] : [])];
    const index = keys.indexOf(latest.winnerId ?? ORDER);
    return index >= 0 ? landOn(0, index, keys.length, 0) : 0;
  });
  const [duration, setDuration] = useState(0);
  const [buyOut, setBuyOut] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const slots: Slot[] = [
    ...members.filter((m) => on.includes(m.id)).map((m) => ({ key: m.id, name: m.isMe ? "Ти" : m.displayName, plaid: m.plaid })),
    ...(on.includes(ORDER) ? [{ key: ORDER, name: "Замовляємо", plaid: null }] : []),
  ];
  const a = 360 / slots.length;

  const spin = useMutation({
    mutationFn: () =>
      api<WheelSpinView>(`/spaces/${spaceId}/menu/wheel`, {
        method: "POST",
        body: JSON.stringify({
          date,
          meal,
          attempt: attempt + 1,
          participantIds: on.filter((k) => k !== ORDER),
          includeOrder: on.includes(ORDER),
        }),
      }),
    onSuccess: (spun) => {
      // Хтось крутив одночасно: показуємо його результат на його колі.
      const keys = [...spun.participantIds, ...(spun.includeOrder ? [ORDER] : [])];
      setOn(keys);
      const ordered = [...members.filter((m) => keys.includes(m.id)).map((m) => m.id), ...(spun.includeOrder ? [ORDER] : [])];
      const index = ordered.indexOf(spun.winnerId ?? ORDER);
      const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
      const ms = still ? 0 : SPIN_MS;
      setDuration(ms);
      setDeg((current) => landOn(current, index, ordered.length, 5));
      setAttempt(spun.attempt);
      timer.current = setTimeout(() => {
        setSpinning(false);
        setResult(spun);
        void client.invalidateQueries({ queryKey: [spaceId, "menu"] });
      }, ms + 150);
    },
    onError: async () => {
      setSpinning(false);
      // Екран застарів: хтось уже перекрутив. Показуємо те, що записано.
      const fresh = await client.fetchQuery({
        queryKey: [spaceId, "menu", "wheel", date, meal],
        queryFn: () => api<{ latest: WheelSpinView | null }>(`/spaces/${spaceId}/menu/wheel?date=${date}&meal=${meal}`),
      });
      if (fresh.latest) {
        setAttempt(fresh.latest.attempt);
        setOn([...fresh.latest.participantIds, ...(fresh.latest.includeOrder ? [ORDER] : [])]);
        setResult(fresh.latest);
      }
    },
  });

  const start = () => {
    if (spinning) return;
    setSpinning(true);
    setResult(null);
    spin.mutate();
  };

  const toggle = (key: string) => {
    const was = on.includes(key);
    // На колесі завжди щонайменше двоє: інакше крутити нема чого.
    if (spinning || result || (was && slots.length < 3)) return;
    setOn((now) => (was ? now.filter((k) => k !== key) : [...now, key]));
    setDeg(0);
    setDuration(0);
  };

  const winner = result ? (result.winnerId === null ? null : members.find((m) => m.id === result.winnerId)) : undefined;
  const when = dayWhen(date, today);
  const title =
    result === null
      ? spinning
        ? "Ану, ану"
        : "Хай вирішить доля"
      : winner === null
        ? `${when.charAt(0).toUpperCase()}${when.slice(1)} замовляємо`
        : winner?.isMe
          ? "Готуєш ти"
          : `Готує ${winner?.displayName ?? ""}`;
  const note =
    result === null
      ? spinning
        ? ""
        : "Торкнись людини, щоб прибрати її з колеса"
      : winner === null
        ? "Плита відпочиває"
        : winner?.isMe
          ? "Не хочеш? Відкупись нагородою"
          : "";
  const dish = week.data?.days.find((d) => d.date === date)?.plan?.dish ?? null;
  const seams = slots.map((_, i) => `M0 0L${point(i * a)}`).join("");

  return (
    <div className="flex min-h-dvh flex-col bg-ground text-ink">
      <header className="flex min-h-11 flex-none items-center justify-center px-4 pb-2" style={{ paddingTop: "calc(12px + var(--inset-top))" }}>
        <h1 className="t-head m-0">
          Хто готує {MEAL_WHAT[meal]}
          {date !== today ? ` ${when}` : ""}
        </h1>
      </header>

      <main className="flex flex-1 flex-col items-center justify-between gap-[18px] px-4 pt-3.5">
        <div className="flex w-full">
          {[...members.map((m) => ({ key: m.id, label: m.isMe ? "Ти" : m.displayName, member: m })), { key: ORDER, label: "Замовити", member: null }].map(
            ({ key, label, member }) => {
              const picked = on.includes(key);
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={picked}
                  onClick={() => toggle(key)}
                  className="flex min-w-0 flex-1 cursor-pointer flex-col items-center gap-1.5 border-0 bg-transparent p-0 text-ink"
                  style={{ opacity: picked ? 1 : 0.45 }}
                >
                  <span className="relative flex">
                    {member ? (
                      <Avatar plaid={member.plaid} name={member.displayName} size={52} />
                    ) : (
                      <span className="flex size-[52px] items-center justify-center rounded-full bg-surface">
                        <Moped size={28} aria-hidden="true" />
                      </span>
                    )}
                    {picked && (
                      <span className="absolute -right-1 -bottom-1 flex rounded-full bg-ground">
                        <CheckCircle size={24} weight="fill" aria-hidden="true" />
                      </span>
                    )}
                  </span>
                  <span className={`max-w-full truncate text-[14px] leading-[18px] ${member ? "" : "text-muted"}`}>{label}</span>
                </button>
              );
            },
          )}
        </div>

        <div className="relative h-[366px] w-[350px] flex-none">
          <div
            className="absolute top-4 left-0 size-[350px]"
            style={{
              transform: `rotate(${deg}deg)`,
              transition: `transform ${duration}ms cubic-bezier(0.12, 0.7, 0.1, 1)`,
              filter: "drop-shadow(0 10px 18px color-mix(in srgb, var(--shade) 22%, transparent))",
            }}
          >
            <svg aria-hidden="true" width="350" height="350" viewBox="-175 -175 350 350" className="block">
              <defs>
                {slots
                  .filter((s) => s.plaid)
                  .map((s) => {
                    const p = s.plaid!.toLowerCase();
                    return (
                      <pattern key={s.key} id={`wheel-${s.key}`} width="40" height="40" patternUnits="userSpaceOnUse">
                        <rect width="40" height="40" style={{ fill: `var(--plaid-${p})` }} />
                        <g style={{ fill: `var(--plaid-${p}-band)`, fillOpacity: 0.55 }}>
                          <rect width="14" height="40" />
                          <rect width="40" height="14" />
                        </g>
                        <g style={{ fill: `var(--plaid-${p}-thread)`, fillOpacity: 0.7 }}>
                          <rect x="26" width="2.6" height="40" />
                          <rect y="26" width="40" height="2.6" />
                        </g>
                        <g style={{ fill: `var(--plaid-${p}-band)`, fillOpacity: 0.5 }}>
                          <rect x="33" width="1.6" height="40" />
                          <rect y="33" width="40" height="1.6" />
                        </g>
                      </pattern>
                    );
                  })}
              </defs>
              <circle r="175" style={{ fill: "var(--ink)" }} />
              {slots.map((s, i) => (
                <path
                  key={s.key}
                  d={`M0 0L${point(i * a)}A${R} ${R} 0 ${a > 180 ? 1 : 0} 1 ${point((i + 1) * a)}Z`}
                  style={{ fill: s.plaid ? `url(#wheel-${s.key})` : "var(--gold)" }}
                />
              ))}
              <path d={seams} style={{ stroke: "var(--surface)", strokeWidth: 5 }} />
              <path d={seams} style={{ stroke: "var(--ink)", strokeWidth: 1.4, strokeDasharray: "7 6" }} />
            </svg>
            {slots.map((s, i) => (
              <span
                key={s.key}
                className="pointer-events-none absolute top-0 left-0 flex size-[350px] justify-center"
                style={{ transform: `rotate(${(i + 0.5) * a}deg)` }}
              >
                <span
                  className="mt-[42px] h-[34px] rounded-[17px] bg-surface px-3.5 text-[16px] leading-[34px] font-[650] whitespace-nowrap text-ink"
                  style={{
                    transform: `rotate(${-((i + 0.5) * a + deg)}deg)`,
                    transition: `transform ${duration}ms cubic-bezier(0.12, 0.7, 0.1, 1)`,
                  }}
                >
                  {s.name}
                </span>
              </span>
            ))}
          </div>
          <span
            aria-hidden="true"
            className="absolute top-[157px] left-[141px] flex size-[68px] items-center justify-center rounded-full bg-surface text-ink"
            style={{ boxShadow: "0 2px 8px color-mix(in srgb, var(--shade) 25%, transparent)" }}
          >
            <CookingPot size={38} weight="fill" />
          </span>
          <svg aria-hidden="true" width="44" height="48" viewBox="0 0 44 48" className="absolute -top-0.5 left-[153px]">
            <path d="M6 4.5h32a3 3 0 0 1 2.5 4.6L24.5 41.6a3 3 0 0 1-5 0L3.5 9.1A3 3 0 0 1 6 4.5Z" style={{ fill: "var(--ink)", stroke: "var(--ground)", strokeWidth: 3 }} />
          </svg>
        </div>

        <div aria-live="polite" className="min-h-[62px] text-center">
          <h2 className="m-0 text-[28px] leading-[34px] font-[750] tracking-[-0.015em]">{title}</h2>
          <p className="t-sub m-0">{note}</p>
        </div>
      </main>

      <div className="flex flex-none flex-col gap-2 px-4 pt-3.5" style={{ paddingBottom: "calc(30px + var(--inset-bottom))" }}>
        {result === null ? (
          <Button size="lg" disabled={spinning} onClick={start} style={{ opacity: spinning ? 0.5 : 1 }}>
            {spinning ? "Крутиться" : "Крутити"}
          </Button>
        ) : (
          <>
            <Button size="lg" onClick={onDone}>
              Домовились
            </Button>
            <div className="flex gap-2">
              {winner?.isMe && (
                <Button variant="secondary" className="flex-1" disabled={!home.data} onClick={() => setBuyOut(true)}>
                  Відкупитись
                </Button>
              )}
              <Button variant="secondary" className="flex-1" onClick={() => setResult(null)}>
                Перекрутити
              </Button>
            </div>
          </>
        )}
      </div>

      {buyOut && home.data && (
        <TaskForm
          spaceId={spaceId}
          today={home.data.today}
          members={members}
          me={me.id}
          suggestions={home.data.suggestions}
          recipe={dish ? { id: dish.id, title: dish.title } : undefined}
          presetTitle={`Приготувати ${MEAL_WHAT[meal]}`}
          onCreated={(assigneeId) => (assigneeId ? actions.cook.mutateAsync({ date, meal, cookId: assigneeId, via: "REQUEST" }) : undefined)}
          onClose={() => setBuyOut(false)}
        />
      )}
    </div>
  );
}
