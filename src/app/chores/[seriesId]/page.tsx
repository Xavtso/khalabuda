"use client";

import { CheckCircle, HourglassMedium, PencilSimple, Repeat } from "@phosphor-icons/react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, use, useCallback, useEffect, useState, type CSSProperties } from "react";
import { dayWhen, queueDay } from "@/domain/time";
import { showBackButton } from "@/telegram";
import { Avatar, plaidClass } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Card, SectionTitle } from "@/ui/card";
import { Skeleton } from "@/ui/skeleton";
import { Toast } from "@/ui/toast";
import { ApiError } from "../../_client/api";
import {
  useCurrentSpaceId,
  useHomeTasks,
  useQueueAction,
  useSeries,
  useSeriesAnswer,
  useSpace,
  useTaskAction,
  type Person,
  type SeriesView,
} from "../../_client/data";
import { accusative, byGender, instrumental } from "../../_client/people";
import { TaskForm } from "../../_screens/task-form";

export default function ChorePage({ params }: { params: Promise<{ seriesId: string }> }) {
  const { seriesId } = use(params);
  return (
    <Suspense>
      <ChoreScreen seriesId={seriesId} />
    </Suspense>
  );
}

function ChoreScreen({ seriesId }: { seriesId: string }) {
  const router = useRouter();
  const search = useSearchParams();
  const current = useCurrentSpaceId();
  // Кнопка під сповіщенням знає халабуду черги; з «Дому» приходимо в поточну.
  const spaceId = search.get("space") ?? current;
  const space = useSpace(spaceId);
  const query = useSeries(spaceId, seriesId);
  const back = useCallback(() => router.push("/"), [router]);
  useEffect(() => showBackButton(back), [back]);

  const view = query.data;
  const gone = query.error instanceof ApiError || view?.archived;
  return (
    <div className="flex h-dvh flex-col bg-ground text-ink">
      {gone ? (
        <>
          <div className="min-h-11 flex-none" style={{ paddingTop: "calc(12px + var(--inset-top))" }} />
          <main className="flex flex-1 flex-col gap-3 px-5 pt-3">
            <h2 className="t-2 m-0">Цієї справи вже немає</h2>
          </main>
        </>
      ) : view && space.data && spaceId ? (
        <ChoreBody spaceId={spaceId} me={space.data.me.id} members={space.data.members} view={view} onLeave={back} />
      ) : (
        <>
          <div className="min-h-11 flex-none" style={{ paddingTop: "calc(12px + var(--inset-top))" }} />
          <main className="flex flex-1 flex-col gap-3 px-5 pt-3">
            <Skeleton className="h-10 w-64 rounded-xl" />
            <Skeleton className="h-5 w-48 rounded-full" />
            <Skeleton className="h-[218px] rounded-[24px]" />
          </main>
        </>
      )}
    </div>
  );
}

type Members = NonNullable<ReturnType<typeof useSpace>["data"]>["members"];

/** Хто й коли висить на мотузці: зроблене щойно, далі черга. */
interface Peg {
  date: string;
  label: string;
  person: Person | null;
  done: boolean;
}

function ChoreBody({ spaceId, me, members, view, onLeave }: { spaceId: string; me: string; members: Members; view: SeriesView; onLeave: () => void }) {
  const queue = useQueueAction(spaceId);
  const task = useTaskAction(spaceId);
  const answer = useSeriesAnswer(spaceId);
  const home = useHomeTasks(spaceId);
  const [editing, setEditing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const busy = queue.isPending || task.isPending || answer.isPending;
  const fail = { onError: () => setProblem("Не вийшло. Спробуй ще раз") };

  const { today, open, upcoming, justDone } = view;
  const mine = open?.assignee?.id === me;
  const asked = open?.swapTo?.id === me;
  const next = upcoming[1]?.person;
  const canSwap = mine && !open?.swapTo && !view.swapping && !!next && next.id !== me;

  const pegs: Peg[] = justDone
    ? [{ date: justDone.date, label: queueDay(justDone.date, today), person: personById(members, me), done: true }, ...upcoming.slice(0, 3).map(peg)]
    : upcoming.map(peg);

  // ---- Рядок під назвою ----
  let status: string;
  if (view.invited) status = `${view.author.name} кличе в чергу`;
  else if (justDone) {
    const who = upcoming[0]?.person;
    const when = upcoming[0] ? dayWhen(upcoming[0].date, today) : "";
    status = who && who.id !== me ? `Готово. ${byGender(who.name, "Наступний", "Наступна")} ${who.name}, ${when}.` : `Готово. Наступний раз ${when}.`;
  } else if (!open) status = "Черга почнеться, щойно хтось погодиться";
  else if (!open.assignee) status = "Хто зробить?";
  else if (mine && open.swapTo) status = `Питаємо ${accusative(open.swapTo.name)}, чи забере ${dayWhen(open.dueDate ?? today, today)}`;
  else if (asked) status = `${open.assignee.name} просить помінятись`;
  else if (mine) status = !open.dueDate || open.dueDate <= today ? "Сьогодні твоя черга" : `Твоя черга ${dayWhen(open.dueDate, today)}`;
  else status = `${open.assignee.name} робить ${!open.dueDate || open.dueDate <= today ? "сьогодні" : dayWhen(open.dueDate, today)}`;

  // ---- Кнопки внизу ----
  const run = (action: Parameters<typeof queue.mutate>[0]["action"], taskId: string) => queue.mutate({ taskId, action }, fail);
  let main: { label: string; onClick: () => void } | null = null;
  let second: { label: string; onClick: () => void } | null = null;
  if (view.invited) {
    main = { label: "Домовились", onClick: () => answer.mutate({ seriesId: view.id, agree: true }, fail) };
    second = { label: "Не можу", onClick: () => answer.mutate({ seriesId: view.id, agree: false }, fail) };
  } else if (justDone) main = { label: "Повернути", onClick: () => run("undo", justDone.taskId) };
  else if (open && asked) {
    main = { label: "Домовились", onClick: () => run("agreeSwap", open.id) };
    second = { label: "Не можу", onClick: () => run("declineSwap", open.id) };
  } else if (open && mine && open.swapTo) main = { label: "Не мінятись, зроблю сам", onClick: () => run("cancelSwap", open.id) };
  else if (open && mine) {
    main = { label: "Зроблено", onClick: () => task.mutate({ taskId: open.id, action: "done" }, fail) };
    if (canSwap && next) second = { label: `Помінятись з ${instrumental(next.name)}`, onClick: () => run("askSwap", open.id) };
  } else if (open && !open.assignee) main = { label: "Беру", onClick: () => task.mutate({ taskId: open.id, action: "take" }, fail) };

  return (
    <>
      <header className="flex min-h-11 flex-none items-center justify-end px-4 pb-2" style={{ paddingTop: "calc(12px + var(--inset-top))" }}>
        {view.author.id === me && (
          <button
            type="button"
            aria-label="Змінити справу"
            onClick={() => setEditing(true)}
            className="box-border flex size-11 flex-none cursor-pointer items-center justify-center rounded-full border-0 bg-surface p-0 text-ink"
          >
            <PencilSimple size={22} aria-hidden="true" />
          </button>
        )}
      </header>

      <main className="no-scrollbar flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pt-1 pb-4">
        <div className="flex-none px-1">
          <h2 className="t-large m-0 text-ink">{view.title}</h2>
          <p aria-live="polite" className="t-sub mt-1 mb-0">
            {status}
          </p>
        </div>

        {pegs.length > 0 && <Clothesline pegs={pegs} me={me} />}

        <Card>
          <ul className="m-0 list-none p-0">
            <li className="box-border flex min-h-[58px] items-center gap-3.5 px-4 py-2 shadow-[0_1px_0_var(--line)] last:shadow-none">
              <Repeat size={24} aria-hidden="true" className="flex-none text-muted" />
              <span className="flex-1">{view.schedule}</span>
            </li>
            {view.members.length > 0 && (
              <li className="box-border flex min-h-[58px] items-center gap-3.5 px-4 py-2">
                <HourglassMedium size={24} aria-hidden="true" className="flex-none text-muted" />
                <span className="flex-1">Не встиг? Справа лишається за тобою, черга чекає</span>
              </li>
            )}
          </ul>
        </Card>

        {view.history.length > 0 && (
          <section className="flex flex-none flex-col gap-2.5">
            <SectionTitle>Останні рази</SectionTitle>
            <Card>
              <ul className="m-0 list-none p-0">
                {view.history.map((h, i) => (
                  <li key={i} className="flex min-h-14 items-center gap-3.5 px-4 shadow-[0_1px_0_var(--line)] last:shadow-none">
                    {h.person && <Avatar plaid={h.person.plaid} name={h.person.name} size={34} />}
                    <span className="flex-1">{h.person?.id === me ? "Ти" : (h.person?.name ?? "")}</span>
                    <span className="t-sub m-0">{h.date}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </section>
        )}
      </main>

      {main && (
        <div className="flex flex-none flex-col gap-2 px-4 pt-2.5" style={{ paddingBottom: "calc(30px + var(--inset-bottom))" }}>
          <Button size="lg" className="w-full" disabled={busy} onClick={main.onClick}>
            {main.label}
          </Button>
          {second && (
            <Button variant="secondary" className="w-full" disabled={busy} onClick={second.onClick}>
              {second.label}
            </Button>
          )}
        </div>
      )}

      {problem && <Toast text={problem} onClose={() => setProblem(null)} />}

      {editing && home.data && (
        <TaskForm
          spaceId={spaceId}
          today={today}
          members={members}
          me={me}
          suggestions={home.data.suggestions}
          series={view}
          onClose={() => setEditing(false)}
          onDeleted={onLeave}
        />
      )}
    </>
  );
}

function peg(row: SeriesView["upcoming"][number]): Peg {
  return { date: row.date, label: row.label, person: row.person, done: false };
}

function personById(members: Members, id: string): Person | null {
  const m = members.find((x) => x.id === id);
  return m ? { id: m.id, name: m.displayName, plaid: m.plaid } : null;
}

// Сорочки на мотузці: місця й нахили з макета на ширині 402, ліво в частках ширини, щоб на 375 висіли там само.
const SPOTS = [
  { left: 22, top: 33, turn: -2 },
  { left: 135, top: 42, turn: 1.5 },
  { left: 225, top: 40, turn: -1.5 },
  { left: 313, top: 30, turn: 2 },
];
const WIDTH = 402;

/** Черга як білизна на мотузці: перша сорочка більша, на зробленій галочка. */
function Clothesline({ pegs, me }: { pegs: Peg[]; me: string }) {
  return (
    <div className="relative -mx-4 h-[218px] flex-none">
      <svg aria-hidden="true" viewBox="0 0 402 70" preserveAspectRatio="none" className="absolute top-0 left-0 h-[70px] w-full">
        <path d="M-10 26Q201 74 412 26" fill="none" stroke="var(--faint)" strokeWidth="3" vectorEffect="non-scaling-stroke" />
      </svg>
      <ol aria-label="Черга" className="m-0 list-none p-0">
        {pegs.slice(0, SPOTS.length).map((p, i) => {
          const spot = SPOTS[i];
          const big = i === 0;
          const name = p.person ? (p.person.id === me ? "Ти" : p.person.name) : "Будь-хто";
          return (
            <li
              key={`${p.date}:${i}`}
              className="absolute flex flex-col items-center gap-2.5"
              style={{ left: `${(spot.left / WIDTH) * 100}%`, top: spot.top, width: big ? 96 : 74 }}
            >
              <Shirt plaid={p.person?.plaid ?? null} letter={(p.person?.name ?? "?").charAt(0).toUpperCase()} big={big} turn={spot.turn} done={p.done} />
              <span className="text-center whitespace-nowrap">
                <span className={`block font-[650] ${big ? "text-[17px] leading-5" : "text-[15px] leading-5"}`}>{name}</span>
                <span className="t-foot m-0">{p.label}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Shirt({ plaid, letter, big, turn, done }: { plaid: Person["plaid"]; letter: string; big: boolean; turn: number; done: boolean }) {
  const style = {
    width: big ? 96 : 74,
    height: big ? 112 : 86,
    borderRadius: big ? "6px 6px 22px 22px" : "6px 6px 18px 18px",
    transform: `rotate(${turn}deg)`,
    boxShadow: "0 8px 14px color-mix(in srgb, var(--shade) 20%, transparent)",
    "--s": big ? 1.05 : 0.85,
  } as CSSProperties;
  const pin = "absolute -top-[7px] h-5 w-[7px] rounded-[3px] bg-[var(--peg)] shadow-[inset_-2px_0_0_var(--pegside)]";
  return (
    <span aria-hidden="true" className={`${plaid ? plaidClass(plaid) : "bg-fill"} relative box-border flex items-center justify-center`} style={style}>
      <span className={`${pin} left-[18%]`} />
      <span className={`${pin} right-[18%]`} />
      <span
        className={`flex items-center justify-center rounded-full bg-white font-[750] text-[var(--shirtletter)] ${big ? "size-11 text-[20px]" : "size-[34px] text-[16px]"}`}
      >
        {letter}
      </span>
      {done && (
        <span className="absolute -right-2 -bottom-2 flex rounded-full bg-white text-toggle">
          <CheckCircle size={38} weight="fill" />
        </span>
      )}
    </span>
  );
}
