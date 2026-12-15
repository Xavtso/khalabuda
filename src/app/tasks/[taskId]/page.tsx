"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, use, useCallback, useEffect, useState, type ReactNode } from "react";
import { dayFor, dayWhen } from "@/domain/time";
import { showBackButton } from "@/telegram";
import { Avatar } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { RewardField } from "@/ui/field";
import { Skeleton } from "@/ui/skeleton";
import { PrizeTicket } from "@/ui/ticket";
import { ApiError } from "../../_client/api";
import { useCurrentSpaceId, useHomeTasks, useSpace, useTask, useTaskAction, type TaskAction, type TaskView } from "../../_client/data";
import { accusative, byGender, dative } from "../../_client/people";
import { dueOnPage } from "../../_client/task-text";
import { DayChips, TaskForm } from "../../_screens/task-form";

const REWARD_MAX = 60;

export default function TaskPage({ params }: { params: Promise<{ taskId: string }> }) {
  const { taskId } = use(params);
  return (
    <Suspense>
      <TaskScreen taskId={taskId} />
    </Suspense>
  );
}

function TaskScreen({ taskId }: { taskId: string }) {
  const router = useRouter();
  const search = useSearchParams();
  const current = useCurrentSpaceId();
  // Кнопка під сповіщенням знає халабуду справи; з «Дому» приходимо в поточну.
  const spaceId = search.get("space") ?? current;
  const space = useSpace(spaceId);
  const query = useTask(spaceId, taskId);
  const back = useCallback(() => router.push("/"), [router]);
  useEffect(() => showBackButton(back), [back]);

  // Справа з черги живе на екрані черги: туди й ведемо, хоч би звідки прийшли.
  const seriesId = query.data?.task.seriesId;
  useEffect(() => {
    if (seriesId) router.replace(`/chores/${seriesId}${spaceId ? `?space=${spaceId}` : ""}`);
  }, [seriesId, spaceId, router]);

  const gone = query.error instanceof ApiError;
  return (
    // Кнопки внизу прибиті до краю екрана, гортається лише середина: так у макеті.
    <div className="flex h-dvh flex-col bg-ground text-ink">
      <div className="min-h-11 flex-none" style={{ paddingTop: "calc(12px + var(--inset-top))" }} />
      {gone ? (
        <main className="flex flex-1 flex-col gap-3 px-5 pt-3">
          <h2 className="t-2 m-0">Цієї справи вже немає</h2>
        </main>
      ) : query.data && !seriesId && space.data && spaceId ? (
        <TaskBody
          key={`${query.data.task.id}:${query.data.task.status}`}
          spaceId={spaceId}
          me={space.data.me.id}
          myName={space.data.members.find((m) => m.isMe)?.displayName ?? ""}
          members={space.data.members}
          today={query.data.today}
          task={query.data.task}
          haggleAsked={search.get("haggle") === "1"}
          onLeave={back}
        />
      ) : (
        <main className="flex flex-1 flex-col gap-3 px-5 pt-3">
          <Skeleton className="h-9 w-48 rounded-full" />
          <Skeleton className="h-10 w-64 rounded-xl" />
          <Skeleton className="h-[190px] rounded-[24px]" />
        </main>
      )}
    </div>
  );
}

type Role = "assignee" | "author" | "own" | "open" | "other";

function roleOf(task: TaskView, me: string): Role {
  if (!task.assignee) return "open";
  const author = task.author.id === me;
  const assignee = task.assignee.id === me;
  if (author && assignee) return "own";
  if (assignee) return "assignee";
  if (author) return "author";
  return "other";
}

function TaskBody({
  spaceId,
  me,
  myName,
  members,
  today,
  task,
  haggleAsked,
  onLeave,
}: {
  spaceId: string;
  me: string;
  myName: string;
  members: NonNullable<ReturnType<typeof useSpace>["data"]>["members"];
  today: string;
  task: TaskView;
  haggleAsked: boolean;
  onLeave: () => void;
}) {
  const role = roleOf(task, me);
  const action = useTaskAction(spaceId);
  const home = useHomeTasks(spaceId);
  const [editing, setEditing] = useState(false);

  // Торг: виконавець на свіжу просьбу, автор у відповідь на чужі умови.
  const canHaggle = (role === "assignee" && task.status === "REQUESTED") || (role === "author" && task.status === "COUNTERED");
  const [haggle, setHaggle] = useState(canHaggle && haggleAsked);
  const [draftReward, setDraftReward] = useState((role === "author" ? (task.counterReward ?? task.reward) : task.reward) ?? "");
  const [draftDue, setDraftDue] = useState((role === "author" ? (task.counterDue ?? task.dueDate) : task.dueDate) ?? today);

  const author = task.author.name;
  const assignee = task.assignee?.name ?? "";
  const other = role === "author" ? assignee : author;
  const busy = action.isPending;
  const run = (name: TaskAction, extra?: { reward?: string | null; due?: string | null }, after?: () => void) =>
    action.mutate({ taskId: task.id, action: name, ...extra }, { onSuccess: after });
  const owed = task.status === "DONE" && !!task.reward && !task.rewardGivenAt && task.author.id !== task.assignee?.id;
  const changed = draftReward.trim() !== (task.reward ?? "") || draftDue !== (task.dueDate ?? today);

  // ---- Хто і коли ----
  const due = dueOnPage(task, today);
  const byline: { person: TaskView["author"]; text: string } = {
    open: { person: task.author, text: task.author.id === me ? `Ти питаєш, хто зробить${due}` : `${author} питає, хто зробить${due}` },
    own: { person: task.author, text: `Твоя справа${due}` },
    assignee: { person: task.author, text: `${author} просить${due}` },
    author: { person: task.assignee ?? task.author, text: `Ти просиш ${accusative(assignee)}${due}` },
    other: { person: task.author, text: `${author} просить ${accusative(assignee)}${due}` },
  }[role];

  // ---- Квиток ----
  let prize = task.status === "COUNTERED" ? (task.counterReward ?? task.reward) : task.reward;
  let label = "Нагорода";
  if (haggle) {
    prize = draftReward.trim() || task.reward;
    label = "Пропонуєш";
  } else if (task.status === "COUNTERED") {
    label = role === "assignee" ? "Пропонуєш" : `${assignee} пропонує`;
  } else if (task.status === "DONE" && role === "assignee") {
    label = "Твоя нагорода";
  }
  const showPrize = !!prize && role !== "own";

  // ---- Підказка під квитком ----
  const hint = haggle
    ? `${other} побачить умови й погодиться або запропонує своє.`
    : hintFor(role, task, today, myName);

  // ---- Кнопки ----
  let main: ReactNode = null;
  let row: ReactNode = null;
  const haggleToggle = (start: string) => (
    <Button variant="secondary" className="flex-1" onClick={() => setHaggle(!haggle)}>
      {haggle ? byGender(myName, "Передумав", "Передумала") : start}
    </Button>
  );
  const edit = (
    <Button variant="secondary" size="lg" className="flex-1" onClick={() => setEditing(true)}>
      Змінити
    </Button>
  );
  const terms = () => ({ reward: draftReward.trim() || null, due: draftDue });

  if (role === "assignee") {
    if (task.status === "REQUESTED") {
      main = haggle ? (
        <Button size="lg" disabled={busy || !changed} onClick={() => run("counter", terms(), () => setHaggle(false))}>
          Запропонувати {dative(author)}
        </Button>
      ) : (
        <Button size="lg" disabled={busy} onClick={() => run("accept")}>
          Домовились
        </Button>
      );
      row = (
        <>
          {haggleToggle("Торгуватись")}
          <Button variant="secondary" className="flex-1" disabled={busy} onClick={() => run("decline", undefined, onLeave)}>
            Не можу
          </Button>
        </>
      );
    } else if (task.status === "ACCEPTED") {
      main = (
        <Button size="lg" disabled={busy} onClick={() => run("done")}>
          Зроблено
        </Button>
      );
    } else if (owed) {
      main = (
        <Button size="lg" disabled={busy} onClick={() => run("rewardGiven")}>
          {byGender(myName, "Отримав", "Отримала")}
        </Button>
      );
    }
  } else if (role === "author") {
    if (task.status === "COUNTERED") {
      main = haggle ? (
        <Button size="lg" disabled={busy} onClick={() => run("propose", terms())}>
          Запропонувати {dative(assignee)}
        </Button>
      ) : (
        <Button size="lg" disabled={busy} onClick={() => run("acceptTerms")}>
          Прийняти умови
        </Button>
      );
      row = haggleToggle("Запропонувати своє");
    } else if (task.status === "SUBMITTED") {
      main = (
        <Button size="lg" disabled={busy} onClick={() => run("confirm")}>
          Підтвердити
        </Button>
      );
      row = (
        <Button variant="secondary" className="flex-1" disabled={busy} onClick={() => run("reject")}>
          Ще не зроблено
        </Button>
      );
    } else if (task.status === "REQUESTED" || task.status === "ACCEPTED") {
      row = edit;
    } else if (owed) {
      main = (
        <Button size="lg" disabled={busy} onClick={() => run("rewardGiven")}>
          {byGender(myName, "Віддав", "Віддала")}
        </Button>
      );
    }
  } else if (role === "own" && task.status === "ACCEPTED") {
    main = (
      <Button size="lg" disabled={busy} onClick={() => run("done")}>
        Зроблено
      </Button>
    );
    row = edit;
  } else if (role === "open" && task.status === "OPEN") {
    main = (
      <Button size="lg" disabled={busy} onClick={() => run("take")}>
        Беру
      </Button>
    );
    if (task.author.id === me) row = edit;
  }

  const struck = task.status === "SUBMITTED" || task.status === "DONE";
  return (
    <>
      <main className="no-scrollbar flex min-h-0 flex-1 flex-col gap-[26px] overflow-y-auto px-5 pt-3 pb-4">
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center gap-2.5">
            <Avatar plaid={byline.person.plaid} name={byline.person.name} size={36} />
            <span className="t-sub m-0">{byline.text}</span>
          </div>
          <h2 className={`t-large m-0 break-words ${struck ? "line-through" : ""}`}>{task.title}</h2>
          {task.note && (
            <p className="mt-1 mb-0 self-start rounded-[6px_20px_20px_20px] bg-surface px-4 py-3 text-[17px] leading-[23px]">{task.note}</p>
          )}
        </div>

        {showPrize && prize && <PrizeTicket plaid={task.author.plaid} label={label} prize={prize} />}

        {haggle && (
          <section className="flex flex-col gap-3">
            <h2 className="t-head m-0">Твої умови</h2>
            <RewardField placeholder="Будь-що" value={draftReward} maxLength={REWARD_MAX} onChange={(e) => setDraftReward(e.target.value)} />
            <DayChips today={today} value={draftDue} onChange={setDraftDue} />
          </section>
        )}

        {hint && (
          <p aria-live="polite" className="m-0 text-[17px] leading-6 text-muted">
            {hint}
          </p>
        )}
      </main>

      {(main || row) && (
        <div className="flex flex-none flex-col gap-2 px-4 pt-2.5" style={{ paddingBottom: "calc(30px + var(--inset-bottom))" }}>
          {main}
          {row && <div className="flex gap-2">{row}</div>}
        </div>
      )}

      {editing && home.data && (
        <TaskForm
          spaceId={spaceId}
          today={today}
          members={members}
          me={me}
          suggestions={home.data.suggestions}
          task={task}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  );
}

/** Що зараз відбувається, одним реченням. Порожньо, коли кнопки й так усе кажуть. */
function hintFor(role: Role, task: TaskView, today: string, myName: string): string {
  const author = task.author.name;
  const assignee = task.assignee?.name ?? "";
  const s = task.status;
  if (s === "CANCELLED") return role === "author" || role === "own" ? "Справу скасовано." : `${author} ${byGender(author, "скасував", "скасувала")} цю справу.`;

  if (role === "assignee") {
    if (s === "COUNTERED") return `Чекаємо, що скаже ${author}.`;
    if (s === "ACCEPTED") return task.dueDate ? `Справа вже у твоєму списку ${dayFor(task.dueDate, today)}.` : "Справа вже у твоєму списку.";
    if (s === "SUBMITTED") return `Чекаємо, поки ${author} підтвердить.`;
    if (s === "DONE") return task.reward ? `${author} ${byGender(author, "підтвердив", "підтвердила")}. Можна лежати.` : "Зроблено.";
    if (s === "DECLINED") return byGender(myName, "Ти сказав, що не можеш.", "Ти сказала, що не можеш.");
    return "";
  }
  if (role === "author") {
    if (s === "REQUESTED") return `Чекаємо, що скаже ${assignee}.`;
    if (s === "COUNTERED") return `${assignee} пропонує інші умови${task.counterDue ? `: ${dayWhen(task.counterDue, today)}` : ""}.`;
    if (s === "ACCEPTED") return `Домовились. Робить ${assignee}.`;
    if (s === "SUBMITTED") return `${assignee} каже, що готово.`;
    if (s === "DONE") return task.reward && !task.rewardGivenAt ? "Зроблено. Нагорода за тобою." : "Зроблено.";
    if (s === "DECLINED") return `${assignee} не може.`;
    return "";
  }
  return s === "DONE" ? "Зроблено." : "";
}
