"use client";

import { CalendarBlank, Ticket, Users } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type ReactNode } from "react";
import { dayName, shiftDate, weekdayTitle, weekendChoice } from "@/domain/time";
import * as telegram from "@/telegram";
import { Avatar } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Chip, ChipRow } from "@/ui/controls";
import { Field, RewardField } from "@/ui/field";
import { Sheet } from "@/ui/sheet";
import { api } from "../_client/api";
import type { SpaceView, TaskView } from "../_client/data";
import { accusative } from "../_client/people";

const TITLE_MAX = 120;
const REWARD_MAX = 60;

type Who = string | "any";

/** Дата з календаря телефона, коли жоден чип не підійшов. */
function DatePicker({ value, min, onPick }: { value: string; min: string; onPick: (date: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <span className="relative flex flex-none">
      <button
        type="button"
        aria-label="Інша дата"
        onClick={() => input.current?.showPicker?.()}
        className="box-border flex size-11 flex-none cursor-pointer items-center justify-center rounded-[22px] border-0 bg-chip p-0 text-ink"
      >
        <CalendarBlank size={22} aria-hidden="true" />
      </button>
      <input
        ref={input}
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        min={min}
        value={value}
        onChange={(e) => e.target.value && onPick(e.target.value)}
        className="pointer-events-none absolute inset-0 opacity-0"
      />
    </span>
  );
}

/** «Сьогодні», «Завтра», «Субота» і календар. Дата з календаря стає своїм чипом. */
export function DayChips({ today, value, onChange }: { today: string; value: string; onChange: (date: string) => void }) {
  const choices = [
    { date: today, label: "Сьогодні" },
    { date: shiftDate(today, 1), label: "Завтра" },
    { date: weekendChoice(today), label: weekdayTitle(weekendChoice(today)) },
  ];
  const custom = choices.some((c) => c.date === value) ? null : value;
  return (
    <ChipRow>
      {choices.map((c) => (
        <Chip key={c.date} selected={c.date === value} onClick={() => onChange(c.date)}>
          {c.label}
        </Chip>
      ))}
      {custom && (
        <Chip selected onClick={() => onChange(custom)}>
          {dayName(custom, today)}
        </Chip>
      )}
      <DatePicker value={value} min={today} onPick={onChange} />
    </ChipRow>
  );
}

/** Хто зробить: «Я», інші мешканці, «Будь-хто». */
function WhoPicker({ me, members, value, onChange }: { me: string; members: SpaceView["members"]; value: Who; onChange: (who: Who) => void }) {
  const people = [...members.filter((m) => m.id === me), ...members.filter((m) => m.id !== me)];
  const option = (key: Who, label: string, face: ReactNode) => {
    const on = value === key;
    return (
      <button
        key={key}
        type="button"
        aria-pressed={on}
        onClick={() => onChange(key)}
        className="flex min-w-[72px] flex-1 cursor-pointer flex-col items-center gap-1.5 border-0 bg-transparent px-0 py-1 text-ink"
      >
        <span className="flex rounded-full p-[3px]" style={{ boxShadow: `0 0 0 3px ${on ? "var(--ink)" : "transparent"}` }}>
          {face}
        </span>
        <span className="text-[15px] leading-5" style={{ fontWeight: on ? 650 : 450 }}>
          {label}
        </span>
      </button>
    );
  };
  return (
    <div className="no-scrollbar -mx-4 flex overflow-x-auto px-4">
      {people.map((m) => option(m.id, m.id === me ? "Я" : m.displayName, <Avatar plaid={m.plaid} name={m.displayName} size={56} />))}
      {option(
        "any",
        "Будь-хто",
        <span className="flex size-14 items-center justify-center rounded-full bg-fill">
          <Users size={28} aria-hidden="true" />
        </span>,
      )}
    </div>
  );
}

/**
 * «Нова справа» і «Змінити»: та сама форма (розділ 7 плану). Унизу при редагуванні «Видалити»:
 * це «Скасувати» з таблиці 4.2, справа лишається в історії.
 */
export function TaskForm({
  spaceId,
  today,
  members,
  me,
  suggestions,
  task,
  onClose,
}: {
  spaceId: string;
  today: string;
  members: SpaceView["members"];
  me: string;
  suggestions: { titles: string[]; rewards: string[] };
  task?: TaskView;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const [id] = useState(() => task?.id ?? crypto.randomUUID());
  const [title, setTitle] = useState(task?.title ?? "");
  const [due, setDue] = useState(task?.dueDate ?? today);
  const [who, setWho] = useState<Who>(task ? (task.assignee?.id ?? "any") : me);
  const [reward, setReward] = useState(task?.reward ?? "");
  const [rewardOpen, setRewardOpen] = useState(!!task?.reward);

  const forOthers = who !== me;
  const person = members.find((m) => m.id === who);
  const cta = task ? "Зберегти" : who === "any" ? "Показати всім" : who === me ? "Додати собі" : `Попросити ${accusative(person?.displayName ?? "")}`;

  const done = async () => {
    await client.invalidateQueries({ queryKey: [spaceId] });
    onClose();
  };
  const save = useMutation({
    mutationFn: () => {
      const body = {
        title: title.trim(),
        dueDate: due,
        assigneeId: who === "any" ? null : who,
        reward: forOthers && rewardOpen && reward.trim() ? reward.trim() : null,
      };
      return task
        ? api(`/spaces/${spaceId}/tasks/${task.id}`, { method: "PATCH", body: JSON.stringify(body) })
        : api(`/spaces/${spaceId}/tasks`, { method: "POST", body: JSON.stringify({ id, ...body }) });
    },
    onSuccess: done,
  });
  const remove = useMutation({
    mutationFn: () => api(`/spaces/${spaceId}/tasks/${id}/actions`, { method: "POST", body: JSON.stringify({ action: "cancel" }) }),
    onSuccess: done,
  });

  return (
    <Sheet
      title={task ? "Змінити" : "Нова справа"}
      onCancel={onClose}
      footer={
        <div className="flex flex-col gap-2">
          <Button size="lg" className="w-full" disabled={!title.trim() || save.isPending} onClick={() => save.mutate()}>
            {cta}
          </Button>
          {task && (
            <Button
              variant="danger"
              size="lg"
              className="w-full"
              disabled={remove.isPending}
              onClick={async () => {
                if (await telegram.confirm("Видалити справу?")) remove.mutate();
              }}
            >
              Видалити
            </Button>
          )}
        </div>
      }
    >
      <div className="flex flex-none flex-col gap-3">
        <Field
          label="Що зробити"
          look="title"
          placeholder="Що зробити?"
          value={title}
          maxLength={TITLE_MAX}
          onChange={(e) => setTitle(e.target.value)}
        />
        {!title.trim() && suggestions.titles.length > 0 && (
          <ChipRow>
            {suggestions.titles.map((t) => (
              <Chip key={t} suggestion onClick={() => setTitle(t)}>
                {t}
              </Chip>
            ))}
          </ChipRow>
        )}
      </div>

      <section className="flex flex-none flex-col gap-3">
        <h2 className="t-head m-0 px-1">Коли</h2>
        <DayChips today={today} value={due} onChange={setDue} />
      </section>

      <section className="flex flex-none flex-col gap-3">
        <h2 className="t-head m-0 px-1">Хто зробить</h2>
        <WhoPicker me={me} members={members} value={who} onChange={setWho} />
      </section>

      {forOthers && !rewardOpen && (
        <button
          type="button"
          onClick={() => setRewardOpen(true)}
          className="box-border flex min-h-16 flex-none cursor-pointer items-center gap-3 rounded-[18px] border-2 border-dashed border-faint bg-transparent px-5 text-left text-ink"
        >
          <Ticket size={26} aria-hidden="true" />
          <span className="flex-1 font-semibold">Додати нагороду</span>
          <span className="t-sub">за бажанням</span>
        </button>
      )}

      {forOthers && rewardOpen && (
        <section className="flex flex-none flex-col gap-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="t-head m-0">Нагорода</h2>
            <button
              type="button"
              onClick={() => {
                setRewardOpen(false);
                setReward("");
              }}
              className="-my-[11px] min-h-11 cursor-pointer border-0 bg-transparent p-0 text-[17px] text-muted"
            >
              Прибрати
            </button>
          </div>
          <RewardField placeholder="Будь-що" value={reward} maxLength={REWARD_MAX} onChange={(e) => setReward(e.target.value)} />
          <ChipRow>
            {suggestions.rewards.map((r) => (
              <Chip key={r} selected={reward === r} onClick={() => setReward(reward === r ? "" : r)}>
                {r}
              </Chip>
            ))}
          </ChipRow>
        </section>
      )}
    </Sheet>
  );
}
