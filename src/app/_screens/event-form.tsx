"use client";

import { Bell, CalendarBlank, CaretLeft, CaretRight, CaretUpDown, Clock, EyeSlash, Minus, Plus, Repeat, Users } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { parseSentence } from "@/domain/sentence";
import { localDate, localTime, minutesOfDay, monthTitle, pastDay, shiftDate, shiftMonth, timeOfDay, weekdayOf } from "@/domain/time";
import * as telegram from "@/telegram";
import { Avatar } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Card } from "@/ui/card";
import { ToggleRow } from "@/ui/controls";
import { Sheet } from "@/ui/sheet";
import { api } from "../_client/api";
import type { EditScope, EventEdit, EventInput, EventRemind, EventRepeat, SpaceView } from "../_client/data";

const TEXT_MAX = 200;
const REPEATS: { value: EventRepeat; label: string }[] = [
  { value: "NONE", label: "Ніколи" },
  { value: "WEEKLY", label: "Щотижня" },
  { value: "MONTHLY", label: "Щомісяця" },
  { value: "YEARLY", label: "Щороку" },
];
const REMINDS: { value: EventRemind; label: string }[] = [
  { value: "DAY", label: "Напередодні" },
  { value: "HOUR", label: "За годину" },
  { value: "NONE", label: "Не треба" },
];
const LENGTHS = [
  [30, "30 хв"],
  [60, "1 год"],
  [90, "1,5 год"],
  [120, "2 год"],
] as const;
const DAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Нд"];
// Кнопки ± 30 хв не заводять початок за північ, як у макеті.
const LAST_START = 23 * 60;

const following = <T,>(list: { value: T }[], value: T) => list[(list.findIndex((o) => o.value === value) + 1) % list.length].value;
const labelOf = <T,>(list: { value: T; label: string }[], value: T) => list.find((o) => o.value === value)?.label ?? "";

/** Що користувач вибрав руками. Нове речення скидає вибір: форма знову показує, що вийшло з тексту. */
interface Picked {
  date?: string;
  start?: string | null;
  minutes?: number;
  repeat?: EventRepeat;
}

export interface EditingEvent {
  id: string;
  at: string;
  title: string;
  repeats: boolean;
  edit: EventEdit;
}

function Line({ icon, label, children, onClick, last }: { icon: ReactNode; label: ReactNode; children?: ReactNode; onClick?: () => void; last?: boolean }) {
  const layout = `box-border flex min-h-[60px] w-full items-center gap-3 px-4 text-left text-ink ${last ? "" : "shadow-[0_1px_0_var(--line)]"}`;
  const body = (
    <>
      <span className="flex flex-none text-muted">{icon}</span>
      <span className="flex-1">{label}</span>
      {children}
    </>
  );
  return onClick ? (
    <button type="button" onClick={onClick} className={`${layout} cursor-pointer border-0 bg-transparent text-[17px]`}>
      {body}
    </button>
  ) : (
    <div className={layout}>{body}</div>
  );
}

function ValueButton({ open, onClick, children }: { open: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onClick}
      className={`box-border min-h-11 cursor-pointer rounded-[14px] border-0 px-3.5 text-[16px] leading-5 font-semibold whitespace-nowrap ${open ? "bg-ink text-inv" : "bg-fill text-ink"}`}
    >
      {children}
    </button>
  );
}

/** Місяць сіткою: Пн … Нд. Минулі дні не вибираються. */
function MonthGrid({ value, today, onPick }: { value: string; today: string; onPick: (date: string) => void }) {
  const [month, setMonth] = useState(`${value.slice(0, 8)}01`);
  const length = Number(shiftDate(shiftMonth(month, 1), -1).slice(8, 10));
  const offset = weekdayOf(month) - 1;
  const canBack = month > today;
  return (
    <div className="px-3 pt-2 pb-3 shadow-[0_1px_0_var(--line)]">
      <div className="flex items-center justify-between px-1">
        <button
          type="button"
          aria-label="Попередній місяць"
          disabled={!canBack}
          onClick={() => setMonth(shiftMonth(month, -1))}
          className="flex size-11 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-ink disabled:opacity-30"
        >
          <CaretLeft size={18} weight="bold" aria-hidden="true" />
        </button>
        <span className="t-head">{monthTitle(month)}</span>
        <button
          type="button"
          aria-label="Наступний місяць"
          onClick={() => setMonth(shiftMonth(month, 1))}
          className="flex size-11 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-ink"
        >
          <CaretRight size={18} weight="bold" aria-hidden="true" />
        </button>
      </div>
      <div className="grid grid-cols-7">
        {DAYS.map((d) => (
          <span key={d} className="text-center text-[13px] leading-7 text-muted">
            {d}
          </span>
        ))}
        {Array.from({ length: offset }, (_, i) => (
          <span key={`gap${i}`} />
        ))}
        {Array.from({ length }, (_, i) => {
          const date = `${month.slice(0, 8)}${String(i + 1).padStart(2, "0")}`;
          const on = date === value;
          const past = date < today && !on;
          return (
            <button
              key={date}
              type="button"
              aria-label={pastDay(date)}
              aria-pressed={on}
              disabled={past}
              onClick={() => onPick(date)}
              className={`h-11 cursor-pointer rounded-[22px] border-0 p-0 text-center text-[16px] font-[550] ${on ? "bg-ink text-inv" : past ? "bg-transparent text-faint" : "bg-transparent text-ink"}`}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * «Нова подія» і «Змінити»: речення зверху, під ним рядки, що завжди показують, що з нього вийшло.
 * Повторювану подію змінюють чи прибирають «лише цю» або «цю й наступні».
 */
export function EventForm({
  spaceId,
  zone,
  members,
  me,
  editing,
  onClose,
  onSaved,
}: {
  spaceId: string;
  zone: string;
  members: SpaceView["members"];
  me: string;
  editing?: EditingEvent;
  onClose: () => void;
  onSaved?: (date: string) => void;
}) {
  const client = useQueryClient();
  // Зараз фіксуємо при відкритті: «завтра» в реченні не має перескочити, поки людина пише.
  const [now] = useState(() => new Date());
  const [id] = useState(() => crypto.randomUUID());
  const [text, setText] = useState(editing?.title ?? "");
  const [picked, setPicked] = useState<Picked>({});
  const [people, setPeople] = useState<string[]>(editing?.edit.members ?? [me]);
  const [remind, setRemind] = useState<EventRemind>(editing?.edit.remind ?? "DAY");
  const [surprise, setSurprise] = useState(editing?.edit.surprise ?? false);
  const [open, setOpen] = useState<"" | "day" | "time">("");
  const [ask, setAsk] = useState<"save" | "delete" | null>(null);

  const today = localDate(now, zone);
  const nowTime = localTime(now, zone);
  const parsed = parseSentence(text, now, zone);
  const base = editing?.edit;
  const start = picked.start !== undefined ? picked.start : (parsed.start ?? base?.start ?? null);
  const date = picked.date ?? parsed.date ?? base?.date ?? (start && start <= nowTime ? shiftDate(today, 1) : today);
  const minutes = picked.minutes ?? parsed.minutes ?? base?.minutes ?? 60;
  const repeat = picked.repeat ?? parsed.repeat ?? base?.repeat ?? "NONE";
  const title = parsed.title;
  const pick = (more: Picked) => setPicked((p) => ({ ...p, ...more }));
  const toggle = (part: "day" | "time") => setOpen((o) => (o === part ? "" : part));

  const dayText = date === today ? "Сьогодні" : date === shiftDate(today, 1) ? "Завтра" : pastDay(date);
  const timeText = start === null ? "Увесь день" : `${start} до ${timeOfDay(minutesOfDay(start) + minutes)}`;
  const firstStart = () => (date === today ? timeOfDay(Math.min(LAST_START, Math.ceil((minutesOfDay(nowTime) + 1) / 60) * 60)) : "14:00");
  const ordered = [...members.filter((m) => m.id === me), ...members.filter((m) => m.id !== me)];

  const done = async () => {
    await client.invalidateQueries({ queryKey: [spaceId] });
    (onSaved ?? (() => onClose()))(date);
  };
  const body: EventInput = { title, date, start, minutes: start ? minutes : null, repeat, remind, surprise, members: people };
  const occurrence = (scope: EditScope) => (editing ? `/spaces/${spaceId}/events/${editing.id}?at=${encodeURIComponent(editing.at)}&scope=${scope}` : "");
  const save = useMutation({
    mutationFn: (scope: EditScope) =>
      editing
        ? api(occurrence(scope), { method: "PATCH", body: JSON.stringify(body) })
        : api(`/spaces/${spaceId}/events`, { method: "POST", body: JSON.stringify({ id, ...body }) }),
    onSuccess: done,
  });
  const remove = useMutation({
    mutationFn: (scope: EditScope) => api(occurrence(scope), { method: "DELETE" }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: [spaceId] });
      onClose();
    },
  });
  const busy = save.isPending || remove.isPending;
  const cta = editing ? "Зберегти" : title ? `Додати «${title}»` : "Додати в календар";

  const footer = ask ? (
    <div className="flex flex-col gap-2.5">
      <p className="t-sub m-0 text-center">{ask === "save" ? "Змінити лише цей раз чи й наступні?" : "Видалити лише цей раз чи й наступні?"}</p>
      <div className="flex gap-2">
        <Button size="lg" variant="secondary" className="flex-1" disabled={busy} onClick={() => (ask === "save" ? save : remove).mutate("one")}>
          Лише цю
        </Button>
        <Button size="lg" className="flex-1" disabled={busy} onClick={() => (ask === "save" ? save : remove).mutate("following")}>
          Цю й наступні
        </Button>
      </div>
    </div>
  ) : (
    <div className="flex flex-col gap-2">
      <Button size="lg" className="w-full" disabled={!title || busy} onClick={() => (editing?.repeats ? setAsk("save") : save.mutate("following"))}>
        {cta}
      </Button>
      {editing && (
        <Button
          variant="danger"
          size="lg"
          className="w-full"
          disabled={busy}
          onClick={async () => {
            if (editing.repeats) setAsk("delete");
            else if (await telegram.confirm("Видалити подію?")) remove.mutate("following");
          }}
        >
          Видалити
        </Button>
      )}
    </div>
  );

  return (
    <Sheet title={editing ? "Змінити" : "Нова подія"} onCancel={onClose} footer={footer}>
      <div className="flex flex-none flex-col gap-2.5">
        <Card className="px-[18px] py-4">
          <textarea
            aria-label="Опиши подію"
            placeholder="Манікюр завтра о 14 на півтори години"
            value={text}
            maxLength={TEXT_MAX}
            onChange={(e) => {
              setText(e.target.value);
              setPicked({});
              setAsk(null);
            }}
            className="block h-[60px] w-full min-w-0 resize-none rounded-md border-0 bg-transparent p-0 text-[24px] leading-[30px] font-bold tracking-[-0.01em] text-ink outline-offset-4 outline-faint placeholder:text-muted"
          />
        </Card>
        <p className="t-foot m-0 px-1.5">Напиши одним реченням, решта заповниться сама</p>
      </div>

      <Card>
        <Line icon={<CalendarBlank size={24} aria-hidden="true" />} label="День">
          <ValueButton open={open === "day"} onClick={() => toggle("day")}>
            {dayText}
          </ValueButton>
        </Line>
        {open === "day" && (
          <MonthGrid
            value={date}
            today={today}
            onPick={(d) => {
              pick({ date: d });
              setOpen("");
            }}
          />
        )}
        <Line icon={<Clock size={24} aria-hidden="true" />} label="Час">
          <ValueButton open={open === "time"} onClick={() => toggle("time")}>
            {timeText}
          </ValueButton>
        </Line>
        {open === "time" && (
          <div className="flex flex-col gap-3 pb-3.5 shadow-[0_1px_0_var(--line)]">
            <ToggleRow title="Увесь день" on={start === null} onChange={(on) => pick({ start: on ? null : firstStart() })} />
            {start !== null && (
              <div className="flex flex-col gap-3 px-4">
                <div className="flex items-center justify-between">
                  <span className="t-sub m-0">Початок</span>
                  <div className="flex items-center rounded-[22px] bg-fill">
                    <button
                      type="button"
                      aria-label="Раніше на пів години"
                      onClick={() => pick({ start: timeOfDay(Math.max(0, minutesOfDay(start) - 30)) })}
                      className="flex size-11 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-ink"
                    >
                      <Minus size={18} weight="bold" aria-hidden="true" />
                    </button>
                    <span className="min-w-[60px] text-center font-[650]">{start}</span>
                    <button
                      type="button"
                      aria-label="Пізніше на пів години"
                      onClick={() => pick({ start: timeOfDay(Math.min(LAST_START, minutesOfDay(start) + 30)) })}
                      className="flex size-11 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-ink"
                    >
                      <Plus size={18} weight="bold" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <div className="flex gap-1.5">
                  {LENGTHS.map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={minutes === value}
                      onClick={() => pick({ minutes: value })}
                      className={`box-border flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-[22px] border-0 p-0 text-[16px] leading-5 font-[550] whitespace-nowrap ${minutes === value ? "bg-ink text-inv" : "bg-fill text-ink"}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
        <Line icon={<Users size={24} aria-hidden="true" />} label="Хто йде">
          <div className="no-scrollbar -mr-1.5 flex overflow-x-auto">
            {ordered.map((m) => {
              const on = people.includes(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-label={m.displayName}
                  aria-pressed={on}
                  // Хтось один іде завжди: подія без людей нікому не потрібна.
                  onClick={() => setPeople(on ? (people.length > 1 ? people.filter((p) => p !== m.id) : people) : [...people, m.id])}
                  className="flex size-11 flex-none cursor-pointer items-center justify-center border-0 bg-transparent p-0"
                  style={{ opacity: on ? 1 : 0.35 }}
                >
                  <span className="flex rounded-full" style={{ boxShadow: `0 0 0 2px var(--surface), 0 0 0 4px ${on ? "var(--ink)" : "transparent"}` }}>
                    <Avatar plaid={m.plaid} name={m.displayName} size={34} />
                  </span>
                </button>
              );
            })}
          </div>
        </Line>
        <Line icon={<Repeat size={24} aria-hidden="true" />} label="Повторювати" onClick={() => pick({ repeat: following(REPEATS, repeat) })}>
          <span className="text-muted">{labelOf(REPEATS, repeat)}</span>
          <CaretUpDown size={18} aria-hidden="true" className="flex-none text-faint" />
        </Line>
        <Line icon={<Bell size={24} aria-hidden="true" />} label="Нагадати" onClick={() => setRemind(following(REMINDS, remind))}>
          <span className="text-muted">{labelOf(REMINDS, remind)}</span>
          <CaretUpDown size={18} aria-hidden="true" className="flex-none text-faint" />
        </Line>
        <ToggleRow
          icon={<EyeSlash size={24} aria-hidden="true" />}
          title="Сюрприз"
          subtitle="інші побачать лише «зайнято»"
          on={surprise}
          onChange={setSurprise}
        />
      </Card>
    </Sheet>
  );
}
