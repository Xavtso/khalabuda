"use client";

import { ArrowsClockwise, CalendarBlank, Ticket, Users } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type ReactNode } from "react";
import { dayName, firstOnOrAfter, monthDay, nextAfter, shiftDate, weekdayDay, weekdayOf, weekdayTitle, weekendChoice } from "@/domain/time";
import * as telegram from "@/telegram";
import { Avatar } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Card } from "@/ui/card";
import { Chip, ChipRow, Segmented, ToggleRow } from "@/ui/controls";
import { Field, RewardField } from "@/ui/field";
import { Sheet } from "@/ui/sheet";
import { api } from "../_client/api";
import type { RepeatFreq, SeriesInput, SeriesView, SpaceView, TaskView } from "../_client/data";
import { accusative } from "../_client/people";

const TITLE_MAX = 120;
const REWARD_MAX = 60;

type Who = string | "any";
type Mode = "once" | "repeat";

const FREQS: { value: RepeatFreq; label: string }[] = [
  { value: "DAILY", label: "Щодня" },
  { value: "WEEKLY", label: "Щотижня" },
  { value: "MONTHLY", label: "Щомісяця" },
];
const DAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Нд"];
const DAYS_FULL = ["Понеділок", "Вівторок", "Середа", "Четвер", "Пʼятниця", "Субота", "Неділя"];
// Менше двох — уже не черга, а повтор для однієї людини.
const QUEUE_MIN = 2;
const PREVIEW = 4;

/** «Оля», «Оля і Соломія», «Оля, Соломія і Іра». */
function listNames(names: string[]): string {
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} і ${names[names.length - 1]}` : (names[0] ?? "");
}

/** Пн … Нд: щотижневий повтор. Хоч один день лишається вибраним. */
function WeekdayPicker({ value, onChange }: { value: number[]; onChange: (days: number[]) => void }) {
  return (
    <div role="group" aria-label="Дні тижня" className="flex justify-between">
      {DAYS.map((label, i) => {
        const day = i + 1;
        const on = value.includes(day);
        return (
          <button
            key={day}
            type="button"
            aria-label={DAYS_FULL[i]}
            aria-pressed={on}
            onClick={() => (on ? value.length > 1 && onChange(value.filter((d) => d !== day)) : onChange([...value, day].sort()))}
            className={`size-[46px] cursor-pointer rounded-full border-0 p-0 text-center text-[15px] font-semibold ${on ? "bg-ink text-inv" : "bg-chip text-ink"}`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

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

/**
 * Хто зробить: «Я», інші мешканці, «Будь-хто». У черзі (queue) кожен вмикається окремо
 * і дістає номер свого місця; «Будь-хто» тоді не має сенсу.
 */
function WhoPicker({
  me,
  members,
  value,
  onChange,
  queue,
  onQueue,
}: {
  me: string;
  members: SpaceView["members"];
  value: Who;
  onChange: (who: Who) => void;
  queue?: string[];
  onQueue?: (queue: string[]) => void;
}) {
  const people = [...members.filter((m) => m.id === me), ...members.filter((m) => m.id !== me)];
  const option = (key: Who, label: string, face: ReactNode) => {
    const place = queue ? queue.indexOf(key) + 1 : 0;
    const on = queue ? place > 0 : value === key;
    const tap = () => {
      if (!queue || !onQueue) return onChange(key);
      if (!on) return onQueue([...queue, key]);
      if (queue.length > QUEUE_MIN) onQueue(queue.filter((id) => id !== key));
    };
    return (
      <button
        key={key}
        type="button"
        aria-pressed={on}
        onClick={tap}
        className="flex min-w-[72px] flex-1 cursor-pointer flex-col items-center gap-1.5 border-0 bg-transparent px-0 py-1 text-ink"
      >
        <span className="relative flex rounded-full p-[3px]" style={{ boxShadow: `0 0 0 3px ${on ? "var(--ink)" : "transparent"}` }}>
          {face}
          {place > 0 && (
            <span className="absolute -top-[5px] -right-[5px] size-[26px] rounded-full bg-ink text-center text-[14px] leading-[26px] font-bold text-inv shadow-[0_0_0_3px_var(--ground)]">
              {place}
            </span>
          )}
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
      {!queue && option(
        "any",
        "Будь-хто",
        <span className="flex size-14 items-center justify-center rounded-full bg-fill">
          <Users size={28} aria-hidden="true" />
        </span>,
      )}
    </div>
  );
}

/** Хто і коли в найближчі рази: попередній перегляд черги, ніби всі погодились і встигають. */
function preview(freq: RepeatFreq, weekdays: number[], today: string, queue: string[]) {
  const rule = { freq, weekdays, monthDay: Number(today.slice(8, 10)) };
  const rows: { date: string; person: string }[] = [];
  let date = firstOnOrAfter(rule, today);
  for (let i = 0; i < PREVIEW && queue.length; i++) {
    rows.push({ date, person: queue[i % queue.length] });
    date = nextAfter(rule, date);
  }
  return rows;
}

/**
 * «Нова справа» і «Змінити»: та сама форма (розділ 7 плану). Унизу при редагуванні «Видалити»:
 * для справи це «Скасувати» з таблиці 4.2, для черги — нових справ більше не буде; історія лишається.
 */
export function TaskForm({
  spaceId,
  today,
  members,
  me,
  suggestions,
  task,
  series,
  recipe,
  presetTitle,
  onClose,
  onDeleted,
  onCreated,
}: {
  spaceId: string;
  today: string;
  members: SpaceView["members"];
  me: string;
  suggestions: { titles: string[]; rewards: string[] };
  task?: TaskView;
  series?: SeriesView;
  /** «Попросити» з рецепта: назва вже написана, а просьба памʼятає рецепт. */
  recipe?: { id: string; title: string };
  /** «Відкупитись» з колеса, коли страви ще немає: «Приготувати вечерю». */
  presetTitle?: string;
  onClose: () => void;
  onDeleted?: () => void;
  /** Просьбу створено: меню запише виконавця кухарем. */
  onCreated?: (assigneeId: string | null) => Promise<unknown> | void;
}) {
  const client = useQueryClient();
  const editing = !!task || !!series;
  const [id] = useState(() => task?.id ?? series?.id ?? crypto.randomUUID());
  const [title, setTitle] = useState(task?.title ?? series?.title ?? (recipe ? `Приготувати «${recipe.title}»` : (presetTitle ?? "")));
  const [due, setDue] = useState(task?.dueDate ?? today);
  const [mode, setMode] = useState<Mode>(series ? "repeat" : "once");
  const [freq, setFreq] = useState<RepeatFreq>(series?.freq ?? "WEEKLY");
  const [weekdays, setWeekdays] = useState<number[]>(series?.weekdays.length ? series.weekdays : [weekdayOf(today)]);
  const active = new Set(members.map((m) => m.id));
  const seriesPeople = series?.members.map((m) => m.person.id).filter((pid) => active.has(pid)) ?? [];
  const canRotate = members.length >= QUEUE_MIN;
  const [rotate, setRotate] = useState(seriesPeople.length >= QUEUE_MIN);
  const [queue, setQueue] = useState<string[]>(
    seriesPeople.length >= QUEUE_MIN ? seriesPeople : [me, ...members.filter((m) => m.id !== me).map((m) => m.id)],
  );
  const [who, setWho] = useState<Who>(
    task
      ? (task.assignee?.id ?? "any")
      : series
        ? seriesPeople.length === 1
          ? seriesPeople[0]
          : seriesPeople.length
            ? me
            : "any"
        : recipe || presetTitle
          ? (members.find((m) => m.id !== me)?.id ?? me)
          : me,
  );
  const [reward, setReward] = useState(task?.reward ?? series?.reward ?? "");
  const [rewardOpen, setRewardOpen] = useState(!!(task?.reward ?? series?.reward));

  const repeat = mode === "repeat";
  const inQueue = repeat && rotate && canRotate;
  const forOthers = inQueue || who !== me;
  const person = members.find((m) => m.id === who);
  const cta = editing
    ? "Зберегти"
    : inQueue
      ? "Запустити чергу"
      : who === "any"
        ? "Показати всім"
        : who === me
          ? "Додати собі"
          : `Попросити ${accusative(person?.displayName ?? "")}`;
  const nameOf = (pid: string) => members.find((m) => m.id === pid);
  // Погоджуються лише ті, хто ще не погоджувався: автор черги і ті, хто вже в ній, не питаються вдруге.
  const agreed = new Set(series?.members.filter((m) => m.accepted).map((m) => m.person.id) ?? []);
  const asked = inQueue ? queue.filter((pid) => pid !== me && !agreed.has(pid)).map((pid) => nameOf(pid)?.displayName ?? "") : [];
  const note = asked.length ? `${listNames(asked)} ${asked.length > 1 ? "погоджуються" : "погоджується"} один раз, далі черга йде сама.` : null;

  const done = async () => {
    if (!editing && !repeat) await onCreated?.(who === "any" ? null : who);
    await client.invalidateQueries({ queryKey: [spaceId] });
    onClose();
  };
  const save = useMutation({
    mutationFn: () => {
      const prize = forOthers && rewardOpen && reward.trim() ? reward.trim() : null;
      if (repeat) {
        const body: SeriesInput = {
          title: title.trim(),
          freq,
          weekdays: freq === "WEEKLY" ? weekdays : [],
          reward: prize,
          queue: inQueue ? queue : who === "any" ? [] : [who],
        };
        return series
          ? api(`/spaces/${spaceId}/series/${series.id}`, { method: "PATCH", body: JSON.stringify(body) })
          : api(`/spaces/${spaceId}/series`, { method: "POST", body: JSON.stringify({ id, ...body }) });
      }
      const body = { title: title.trim(), dueDate: due, assigneeId: who === "any" ? null : who, reward: prize, recipeId: task ? undefined : recipe?.id };
      return task
        ? api(`/spaces/${spaceId}/tasks/${task.id}`, { method: "PATCH", body: JSON.stringify(body) })
        : api(`/spaces/${spaceId}/tasks`, { method: "POST", body: JSON.stringify({ id, ...body }) });
    },
    onSuccess: done,
  });
  const remove = useMutation({
    mutationFn: () =>
      series
        ? api(`/spaces/${spaceId}/series/${series.id}`, { method: "DELETE" })
        : api(`/spaces/${spaceId}/tasks/${id}/actions`, { method: "POST", body: JSON.stringify({ action: "cancel" }) }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: [spaceId] });
      (onDeleted ?? onClose)();
    },
  });

  return (
    <Sheet
      title={editing ? "Змінити" : "Нова справа"}
      onCancel={onClose}
      footer={
        <div className="flex flex-col gap-2">
          <Button size="lg" className="w-full" disabled={!title.trim() || save.isPending} onClick={() => save.mutate()}>
            {cta}
          </Button>
          {editing && (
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
        {!editing && (
          <Segmented
            label="Коли"
            options={[
              { value: "once", label: "Один раз" },
              { value: "repeat", label: "Повторювати" },
            ]}
            value={mode}
            onChange={setMode}
          />
        )}
        {repeat ? (
          <>
            <ChipRow>
              {FREQS.map((f) => (
                <Chip key={f.value} selected={freq === f.value} onClick={() => setFreq(f.value)}>
                  {f.label}
                </Chip>
              ))}
            </ChipRow>
            {freq === "WEEKLY" && <WeekdayPicker value={weekdays} onChange={setWeekdays} />}
          </>
        ) : (
          <DayChips today={today} value={due} onChange={setDue} />
        )}
      </section>

      <section className="flex flex-none flex-col gap-3">
        <h2 className="t-head m-0 px-1">{inQueue ? "Хто в черзі" : "Хто зробить"}</h2>
        <WhoPicker
          me={me}
          members={members}
          value={who}
          onChange={setWho}
          queue={inQueue ? queue : undefined}
          onQueue={setQueue}
        />
        {repeat && canRotate && (
          <Card>
            <ToggleRow
              on={inQueue}
              onChange={setRotate}
              title="По черзі"
              subtitle="щоразу хтось інший"
              icon={<ArrowsClockwise size={24} aria-hidden="true" />}
            />
            {inQueue && (
              <ol aria-label="Чия черга далі" className="m-0 flex list-none px-2 py-3.5 shadow-[0_-1px_0_var(--line)]">
                {preview(freq, weekdays, today, queue).map((row) => {
                  const m = nameOf(row.person);
                  return (
                    <li key={row.date} className="flex flex-1 flex-col items-center gap-1.5">
                      {m && <Avatar plaid={m.plaid} name={m.displayName} size={34} />}
                      <span className="text-[13px] leading-[18px] text-ink">{freq === "MONTHLY" ? monthDay(row.date) : weekdayDay(row.date)}</span>
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>
        )}
        {note && <p className="t-foot m-0 px-1.5">{note}</p>}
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
