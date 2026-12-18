"use client";

import { BellRinging, Briefcase, CaretRight, LinkSimple, Plus, Repeat } from "@phosphor-icons/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useRef, useState, type CSSProperties } from "react";
import { dayHeading, dayOfMonth, localDate, shiftDate, weekStart, weekdayOf, weekdayTitle } from "@/domain/time";
import { plaidClass, type Plaid } from "@/ui/avatar";
import { IconButton } from "@/ui/button";
import { Skeleton } from "@/ui/skeleton";
import { TabBar } from "@/ui/tabs";
import { useCalendar, useCurrentSpaceId, useEvent, useSpace, type Occurrence, type SpaceView } from "../_client/data";
import { EventForm } from "../_screens/event-form";

const DAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Нд"];
// Скільки треба провести пальцем по смузі тижня, щоб перегорнути тиждень.
const SWIPE_PX = 50;

export default function CalendarPage() {
  return (
    <Suspense>
      <CalendarScreen />
    </Suspense>
  );
}

/** Кольори людей того дня в порядку халабуди; сюрприз — сіра крапка без людини. */
function dotsOf(events: Occurrence[], members: SpaceView["members"]): string[] {
  const plaids = new Set<Plaid>();
  let busy = false;
  for (const e of events) {
    if (e.busy) busy = true;
    else for (const p of e.people) if (p.plaid) plaids.add(p.plaid);
  }
  const ordered = members.map((m) => m.plaid).filter((p) => plaids.has(p));
  return [...ordered.map((p) => `var(--plaid-${p.toLowerCase()})`), ...(busy ? ["var(--faint)"] : [])];
}

function CalendarScreen() {
  const search = useSearchParams();
  const current = useCurrentSpaceId();
  // Кнопка під нагадуванням знає халабуду й день події.
  const spaceId = search.get("space") ?? current;
  const space = useSpace(spaceId);
  const zone = space.data?.space.timezone;
  const [now] = useState(() => new Date());
  const [picked, setPicked] = useState<string | null>(search.get("day"));
  const [form, setForm] = useState<"new" | { id: string; at: string } | null>(null);
  const touch = useRef<number | null>(null);

  const today = zone ? localDate(now, zone) : null;
  const day = picked ?? today;
  const week = day ? weekStart(day) : null;
  const calendar = useCalendar(week ? spaceId : undefined, week, 7);
  const data = calendar.data;
  const members = space.data?.members ?? [];
  const shown = day ? (weekdayOf(day) === 7 ? [day] : [day, shiftDate(day, 1)]) : [];

  return (
    <div className="relative flex min-h-dvh flex-col">
      <header className="flex min-h-11 flex-none items-center justify-between gap-3 px-5 pb-3" style={{ paddingTop: "calc(12px + var(--inset-top))" }}>
        <h1 className="t-large m-0 text-ink">Календар</h1>
        <IconButton label="Додати подію" disabled={!space.data} onClick={() => setForm("new")}>
          <Plus size={22} weight="bold" aria-hidden="true" />
        </IconButton>
      </header>

      <div
        className="mx-4 mb-5 flex flex-none rounded-[22px] bg-surface px-1.5 py-2"
        onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touch.current === null || !day) return;
          const dx = e.changedTouches[0].clientX - touch.current;
          touch.current = null;
          if (Math.abs(dx) > SWIPE_PX) setPicked(shiftDate(day, dx < 0 ? 7 : -7));
        }}
      >
        {week
          ? DAYS.map((label, i) => {
              const date = shiftDate(week, i);
              const on = date === day;
              const events = data?.days.find((d) => d.date === date)?.events ?? [];
              return (
                <button
                  key={date}
                  type="button"
                  aria-label={`${weekdayTitle(date)}, ${dayOfMonth(date)}`}
                  aria-pressed={on}
                  onClick={() => setPicked(date)}
                  className={`flex min-h-[70px] flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-[18px] border-0 p-0 ${on ? "bg-ink text-inv" : "bg-transparent text-ink"}`}
                >
                  <span className="text-[13px] leading-4 opacity-75">{label}</span>
                  <span className="text-[19px] leading-6 font-[650]">{Number(date.slice(8, 10))}</span>
                  <span className="flex h-2 items-center gap-[3px]">
                    {dotsOf(events, members).map((color) => (
                      <span
                        key={color}
                        className="size-1.5 rounded-full"
                        style={{ background: color, boxShadow: `0 0 0 1px ${on ? "var(--white)" : "transparent"}` }}
                      />
                    ))}
                  </span>
                </button>
              );
            })
          : <Skeleton className="h-[70px] flex-1 rounded-[18px]" />}
      </div>

      <main className="flex flex-1 flex-col gap-6 px-4" style={{ paddingBottom: "calc(120px + var(--inset-bottom))" }}>
        {data && today ? (
          <>
            {shown.map((date) => {
              const events = data.days.find((d) => d.date === date)?.events ?? [];
              return (
                <section key={date} className="flex flex-col gap-2.5">
                  <h2 className="t-2 m-0 px-1 text-ink">{dayHeading(date, today)}</h2>
                  {events.length === 0 ? (
                    <p className="t-sub m-0 px-1">Планів немає. Усі вдома.</p>
                  ) : (
                    <ul className="m-0 flex list-none flex-col gap-2 p-0">
                      {events.map((e) => (
                        <EventCard key={`${e.id}:${e.at}`} event={e} onOpen={() => setForm({ id: e.id, at: e.at })} />
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
            {data.digestAt && (
              <p className="m-0 flex flex-none items-center gap-3 rounded-[22px] bg-surface px-4 py-3.5 text-[15px] leading-5 text-muted">
                <BellRinging size={24} aria-hidden="true" className="flex-none text-ink" />
                <span>О {data.digestAt} бот нагадає всім про завтра, щоб ніхто не питав «а ти куди?»</span>
              </p>
            )}
            <Link
              href="/calendars"
              className={`flex min-h-16 flex-none items-center gap-3 rounded-[22px] bg-surface px-4 text-ink no-underline ${data.digestAt ? "-mt-3.5" : ""}`}
            >
              <LinkSimple size={24} className="flex-none" aria-hidden="true" />
              <span className="flex-1">
                <span className="block font-semibold">Звʼязати з телефоном</span>
                <span className="block text-[13px] leading-[18px] text-muted">Google, Apple, Outlook</span>
              </span>
              <CaretRight size={18} weight="bold" className="flex-none text-faint" aria-hidden="true" />
            </Link>
          </>
        ) : (
          <Skeleton className="h-[160px] rounded-[22px]" />
        )}
      </main>
      <TabBar />

      {form === "new" && spaceId && space.data && (
        <EventForm
          spaceId={spaceId}
          zone={space.data.space.timezone}
          members={space.data.members}
          me={space.data.me.id}
          onClose={() => setForm(null)}
          onSaved={(date) => {
            setForm(null);
            setPicked(date);
          }}
        />
      )}
      {form && form !== "new" && spaceId && space.data && (
        <EditEvent spaceId={spaceId} space={space.data} id={form.id} at={form.at} onClose={() => setForm(null)} onSaved={(date) => (setForm(null), setPicked(date))} />
      )}
    </div>
  );
}

/** «Змінити»: спершу дістаємо подію з тим, що треба формі. */
function EditEvent({
  spaceId,
  space,
  id,
  at,
  onClose,
  onSaved,
}: {
  spaceId: string;
  space: SpaceView;
  id: string;
  at: string;
  onClose: () => void;
  onSaved: (date: string) => void;
}) {
  const event = useEvent(spaceId, id, at);
  const data = event.data;
  if (!data?.edit) return null;
  return (
    <EventForm
      spaceId={spaceId}
      zone={space.space.timezone}
      members={space.members}
      me={space.me.id}
      editing={{ id, at, title: data.title, repeats: data.repeats, edit: data.edit }}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}

/** Картка події: смужка людей, час, назва і хто йде. Чужий сюрприз — лише час і «Зайнято». */
function EventCard({ event, onOpen }: { event: Occurrence; onOpen: () => void }) {
  const body = (
    <>
      <span aria-hidden="true" className="flex w-3.5 flex-none flex-col">
        {event.busy || event.people.length === 0 ? (
          <span className="flex-1 bg-fill" />
        ) : (
          event.people.map((p) => <span key={p.id} className={`flex-1 ${p.plaid ? plaidClass(p.plaid) : "bg-fill"}`} style={{ "--s": 0.45 } as CSSProperties} />)
        )}
      </span>
      <span className="flex w-[62px] flex-none flex-col justify-center pl-3.5">
        {event.allDay ? (
          <span className="t-foot m-0">увесь день</span>
        ) : (
          <>
            <span className="text-[17px] leading-[22px] font-semibold text-ink">{event.start}</span>
            <span className="t-foot m-0">{event.end}</span>
          </>
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col justify-center px-2 text-left">
        <span className="text-[17px] leading-[22px] font-semibold text-ink">{event.busy ? "Зайнято" : event.title}</span>
        {!event.busy && event.who && <span className="t-sub m-0">{event.who}</span>}
      </span>
      {!event.busy && (event.external || event.repeats) && (
        <span className="flex self-center pr-4 text-faint">
          {event.external ? <Briefcase size={20} aria-label="З календаря телефона" /> : <Repeat size={20} aria-hidden="true" />}
        </span>
      )}
    </>
  );
  const layout = "box-border flex min-h-[72px] w-full items-stretch overflow-hidden rounded-[20px] bg-surface p-0";
  return (
    <li className="flex">
      {!event.busy && event.mine ? (
        <button type="button" onClick={onOpen} className={`${layout} cursor-pointer border-0 text-ink`}>
          {body}
        </button>
      ) : (
        <div className={layout}>{body}</div>
      )}
    </li>
  );
}
