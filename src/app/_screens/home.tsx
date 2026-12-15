"use client";

import { Check, GearSix, PlusCircle } from "@phosphor-icons/react";
import Link from "next/link";
import { useState } from "react";
import { dayName, dayWhen, formatDayTitle } from "@/domain/time";
import { Avatar, AvatarStack } from "@/ui/avatar";
import { Button, ButtonLink } from "@/ui/button";
import { Canopy } from "@/ui/canopy";
import { Card, SectionTitle } from "@/ui/card";
import { Skeleton } from "@/ui/skeleton";
import { TabBar } from "@/ui/tabs";
import { RewardTicket } from "@/ui/ticket";
import { useHomeTasks, useSpace, useTaskAction, type TaskView } from "../_client/data";
import { dueOnCard, promised } from "../_client/task-text";
import { TaskForm } from "./task-form";

/** «Дім» халабуди. */
export function HomeScreen({ spaceId }: { spaceId: string | undefined }) {
  const space = useSpace(spaceId);
  const tasks = useHomeTasks(spaceId);
  const [adding, setAdding] = useState(false);
  const data = space.data;
  const home = tasks.data;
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
            <h1 className="t-large m-0 truncate text-ink">{data?.space.name ?? " "}</h1>
            {/* «/» пререндериться під час збірки: дата звідти була б днем збірки, тож рахуємо її лише в браузері. */}
            <p className="t-sub m-0">{data ? formatDayTitle(new Date(), data.space.timezone) : " "}</p>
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
              <GearSix size={24} />
            </Link>
          </div>
        </div>

        {home && spaceId ? (
          <>
            {home.asks.length > 0 && (
              <div className="-mt-2 flex flex-col gap-2.5">
                {home.asks.map((t) => (
                  <AskCard key={t.id} spaceId={spaceId} task={t} today={home.today} />
                ))}
              </div>
            )}
            <TodaySection spaceId={spaceId} tasks={home.mine} today={home.today} onAdd={() => setAdding(true)} first={home.asks.length === 0} />
            {home.later.length > 0 && (
              <TaskList title="Пізніше" spaceId={spaceId} tasks={home.later} today={home.today} trailingDay />
            )}
            {home.requests.length > 0 && <RequestsSection tasks={home.requests} />}
            {home.open.length > 0 && <OpenSection spaceId={spaceId} tasks={home.open} />}
          </>
        ) : (
          <Skeleton className="-mt-2 h-[60px] rounded-[22px]" />
        )}
      </main>
      <TabBar visible={["home"]} />
      {adding && spaceId && data && home && (
        <TaskForm
          spaceId={spaceId}
          today={home.today}
          members={data.members}
          me={data.me.id}
          suggestions={home.suggestions}
          onClose={() => setAdding(false)}
        />
      )}
    </div>
  );
}

/** Картка зверху: просьба до тебе, торг на твою просьбу чи «готово», яке чекає підтвердження. */
function AskCard({ spaceId, task, today }: { spaceId: string; task: TaskView; today: string }) {
  const action = useTaskAction(spaceId);
  const href = `/tasks/${task.id}`;
  const busy = action.isPending;
  const run = (name: "accept" | "acceptTerms" | "confirm" | "reject") => action.mutate({ taskId: task.id, action: name });

  let who = task.author;
  let line = `${task.author.name} просить${dueOnCard(task, today)}`;
  let prize = task.reward;
  let buttons = (
    <>
      <Button className="flex-1" disabled={busy} onClick={() => run("accept")}>
        Домовились
      </Button>
      <ButtonLink variant="secondary" href={`${href}?haggle=1`}>
        Торгуватись
      </ButtonLink>
    </>
  );
  if (task.status === "COUNTERED" && task.assignee) {
    who = task.assignee;
    line = `${task.assignee.name} пропонує${task.counterDue ? ` ${dayWhen(task.counterDue, today)}` : ""}`;
    prize = task.counterReward ?? task.reward;
    buttons = (
      <>
        <Button className="flex-1" disabled={busy} onClick={() => run("acceptTerms")}>
          Прийняти умови
        </Button>
        <ButtonLink variant="secondary" href={`${href}?haggle=1`}>
          Запропонувати своє
        </ButtonLink>
      </>
    );
  } else if (task.status === "SUBMITTED" && task.assignee) {
    who = task.assignee;
    line = `${task.assignee.name} каже, що готово`;
    buttons = (
      <>
        <Button className="flex-1" disabled={busy} onClick={() => run("confirm")}>
          Підтвердити
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => run("reject")}>
          Ще не зроблено
        </Button>
      </>
    );
  }

  return (
    <Card className="flex flex-col gap-4 p-[18px]">
      <Link href={href} className="flex flex-col gap-3 text-ink no-underline">
        <span className="flex items-center gap-2.5">
          <Avatar plaid={who.plaid} name={who.name} size={32} />
          <span className="t-sub m-0 flex-1">{line}</span>
          {prize && <RewardTicket>{prize}</RewardTicket>}
        </span>
        <span className="text-[24px] leading-[30px] font-bold tracking-[-0.01em]">{task.title}</span>
      </Link>
      <div className="flex gap-2">{buttons}</div>
    </Card>
  );
}

/** Кружечок «Зроблено». Зелений із галочкою — уже зроблено; торг ще триває — не натискається. */
function DoneCircle({ spaceId, task }: { spaceId: string; task: TaskView }) {
  const action = useTaskAction(spaceId);
  const on = task.status === "SUBMITTED" || task.status === "DONE" || action.isPending;
  const waiting = task.status === "COUNTERED";
  return (
    <button
      type="button"
      aria-label={`Зроблено: ${task.title}`}
      aria-pressed={on}
      disabled={on || waiting}
      onClick={() => action.mutate({ taskId: task.id, action: "done" })}
      className="flex min-h-11 flex-none cursor-pointer items-center border-0 bg-transparent p-0 text-white disabled:cursor-default"
    >
      <span
        className={`box-border flex size-[26px] items-center justify-center rounded-full border-2 ${on ? "border-toggle bg-toggle" : "border-faint bg-transparent"} ${waiting ? "opacity-40" : ""}`}
      >
        {on && <Check size={15} weight="bold" aria-hidden="true" />}
      </span>
    </button>
  );
}

function subtitle(task: TaskView, today: string): string | null {
  const author = task.author.id === task.assignee?.id ? null : task.author.name;
  if (task.status === "COUNTERED" && author) return `чекаємо, що скаже ${author}`;
  if (task.status === "SUBMITTED" && author) return `чекаємо, поки ${author} підтвердить`;
  if (task.status !== "DONE" && task.dueDate && task.dueDate < today) return dayName(task.dueDate, today);
  return null;
}

/** Рядок справи: кружечок окремо, решта рядка відкриває справу. */
function TaskRow({ spaceId, task, today, trailingDay }: { spaceId: string; task: TaskView; today: string; trailingDay?: boolean }) {
  const done = task.status === "SUBMITTED" || task.status === "DONE";
  const note = subtitle(task, today);
  const prize = promised(task);
  return (
    <li className="flex min-h-14 items-center gap-3.5 pl-4 shadow-[0_1px_0_var(--line)]">
      <DoneCircle spaceId={spaceId} task={task} />
      <Link href={`/tasks/${task.id}`} className={`flex flex-1 items-center gap-3 pr-4 text-ink no-underline ${note ? "min-h-16" : "min-h-14"}`}>
        <span className="min-w-0 flex-1">
          <span className={`block ${done ? "text-muted line-through" : ""}`}>{task.title}</span>
          {note && <span className="t-foot m-0 block">{note}</span>}
        </span>
        {prize ? (
          <RewardTicket>{prize}</RewardTicket>
        ) : trailingDay && task.dueDate ? (
          <span className="t-sub m-0">{dayName(task.dueDate, today)}</span>
        ) : task.dueTime ? (
          <span className="t-sub m-0">{task.dueTime}</span>
        ) : null}
      </Link>
    </li>
  );
}

function TaskList({ title, spaceId, tasks, today, trailingDay }: { title: string; spaceId: string; tasks: TaskView[]; today: string; trailingDay?: boolean }) {
  return (
    <section className="flex flex-col gap-2.5">
      <SectionTitle>{title}</SectionTitle>
      <Card>
        <ul className="m-0 list-none p-0">
          {tasks.map((t) => (
            <TaskRow key={t.id} spaceId={spaceId} task={t} today={today} trailingDay={trailingDay} />
          ))}
        </ul>
      </Card>
    </section>
  );
}

function AddRow({ onAdd }: { onAdd: () => void }) {
  return (
    <button
      type="button"
      onClick={onAdd}
      className="box-border flex min-h-[54px] w-full cursor-pointer items-center gap-3.5 border-0 bg-transparent px-4 text-left text-[17px] leading-[22px] font-semibold text-ink"
    >
      <PlusCircle size={26} weight="fill" aria-hidden="true" />
      Додати справу
    </button>
  );
}

/** «Сьогодні». Порожньо: «Сьогодні вільно» і «Додати справу» (розділ 7 плану). */
function TodaySection({ spaceId, tasks, today, onAdd, first }: { spaceId: string; tasks: TaskView[]; today: string; onAdd: () => void; first: boolean }) {
  if (tasks.length === 0) {
    return (
      <Card className={first ? "-mt-2" : ""}>
        <p className="t-head m-0 flex min-h-14 items-center px-4 shadow-[0_1px_0_var(--line)]">Сьогодні вільно</p>
        <AddRow onAdd={onAdd} />
      </Card>
    );
  }
  return (
    <section className="flex flex-col gap-2.5">
      <SectionTitle>Сьогодні</SectionTitle>
      <Card>
        <ul className="m-0 list-none p-0">
          {tasks.map((t) => (
            <TaskRow key={t.id} spaceId={spaceId} task={t} today={today} />
          ))}
        </ul>
        <AddRow onAdd={onAdd} />
      </Card>
    </section>
  );
}

const REQUEST_STATE: Partial<Record<TaskView["status"], string>> = {
  REQUESTED: "чекає відповіді",
  ACCEPTED: "домовились",
  DECLINED: "не може",
};

/** Твої просьби до інших: звідси їх можна змінити чи скасувати. */
function RequestsSection({ tasks }: { tasks: TaskView[] }) {
  return (
    <section className="flex flex-col gap-2.5">
      <SectionTitle>Твої просьби</SectionTitle>
      <Card>
        <ul className="m-0 list-none p-0">
          {tasks.map((t) => (
            <li key={t.id} className="shadow-[0_1px_0_var(--line)]">
              <Link href={`/tasks/${t.id}`} className="box-border flex min-h-14 items-center gap-3.5 px-4 text-ink no-underline">
                {t.assignee && <Avatar plaid={t.assignee.plaid} name={t.assignee.name} size={26} />}
                <span className="min-w-0 flex-1 truncate">{t.title}</span>
                <span className="t-sub m-0">{REQUEST_STATE[t.status]}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}

/** «Хто зробить?». Узяв — кнопка каже «Твоя справа», доки ти на цьому екрані. */
function OpenSection({ spaceId, tasks }: { spaceId: string; tasks: TaskView[] }) {
  const action = useTaskAction(spaceId);
  const [taken, setTaken] = useState<TaskView[]>([]);
  const shown = [...tasks, ...taken.filter((t) => !tasks.some((x) => x.id === t.id))];
  return (
    <section className="flex flex-col gap-2.5">
      <SectionTitle>Хто зробить?</SectionTitle>
      {shown.map((t) => {
        const mine = taken.some((x) => x.id === t.id);
        return (
          <Card key={t.id} className="flex items-center gap-3 py-2 pr-2 pl-4">
            <Link href={`/tasks/${t.id}`} className="min-w-0 flex-1 text-ink no-underline">
              {t.title}
            </Link>
            <Button
              variant="secondary"
              size="sm"
              disabled={mine || action.isPending}
              onClick={() => action.mutate({ taskId: t.id, action: "take" }, { onSuccess: () => setTaken((list) => [...list, t]) })}
            >
              {mine ? "Твоя справа" : "Беру"}
            </Button>
          </Card>
        );
      })}
    </section>
  );
}
