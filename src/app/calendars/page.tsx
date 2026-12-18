"use client";

import { CalendarBlank, CalendarCheck, EyeSlash, LinkSimple } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useState } from "react";
import * as telegram from "@/telegram";
import { Button, buttonClass } from "@/ui/button";
import { Card, SectionTitle } from "@/ui/card";
import { Segmented, ToggleRow } from "@/ui/controls";
import { Field } from "@/ui/field";
import { Screen } from "@/ui/screen";
import { Sheet } from "@/ui/sheet";
import { Skeleton } from "@/ui/skeleton";
import { api } from "../_client/api";
import { useCurrentSpaceId, usePhoneCalendars, type PhoneCalendars } from "../_client/data";

type ShareMode = PhoneCalendars["links"][number]["shareMode"];

const SHARE: { value: ShareMode; label: string }[] = [
  { value: "TITLES", label: "З назвами" },
  { value: "BUSY", label: "Лише «зайнято»" },
];

export default function CalendarsPage() {
  return (
    <Suspense>
      <Calendars />
    </Suspense>
  );
}

function Calendars() {
  const router = useRouter();
  const search = useSearchParams();
  const client = useQueryClient();
  const spaceId = useCurrentSpaceId();
  const calendars = usePhoneCalendars(spaceId);
  const [adding, setAdding] = useState(false);
  const fromSettings = search.get("from") === "settings";
  const back = useCallback(() => router.push(fromSettings ? "/settings" : "/calendar"), [router, fromSettings]);
  const key = [spaceId, "calendars"];

  const drop = useMutation({
    mutationFn: (id: string) => api(`/spaces/${spaceId}/calendars/links/${id}`, { method: "DELETE" }),
    onMutate: (id) => {
      client.setQueryData<PhoneCalendars>(key, (old) => (old ? { ...old, links: old.links.filter((l) => l.id !== id) } : old));
    },
    // Події цього календаря зникають і з «Календаря».
    onSettled: () => client.invalidateQueries({ queryKey: [spaceId] }),
  });

  const feed = useMutation({
    mutationFn: (input: { apple?: boolean; onlyMine?: boolean }) =>
      api<{ url: string | null }>(`/spaces/${spaceId}/calendars`, { method: "PUT", body: JSON.stringify(input) }),
    onMutate: (input) => {
      client.setQueryData<PhoneCalendars>(key, (old) => (old ? { ...old, ...input } : old));
    },
    // Посилання сервер показує лише раз: одразу віддаємо його телефону, той запропонує підписатися.
    onSuccess: (result) => {
      if (result.url) telegram.openLink(result.url);
    },
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });

  const data = calendars.data;

  return (
    <Screen title="Календарі" onBack={back}>
      <section className="flex flex-none flex-col gap-2.5">
        <SectionTitle>З телефона в халабуду</SectionTitle>
        <p className="t-sub m-0 px-1">Решта бачитиме, коли ти зайнятий.</p>
        {!data ? (
          <Skeleton className="h-[68px] rounded-[22px]" />
        ) : (
          <Card>
            {data.links.map((link) => (
              <div key={link.id} className="flex min-h-[68px] items-center gap-3 pr-3 pl-4 shadow-[0_1px_0_var(--line)]">
                <CalendarBlank size={24} className="flex-none text-muted" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{link.label}</span>
                  {link.broken ? (
                    <span className="block text-[13px] leading-[18px] text-danger">{link.provider}, підʼєднай знову</span>
                  ) : (
                    <span className="block text-[13px] leading-[18px] text-muted">
                      {link.provider}, {link.shareMode === "BUSY" ? "лише «зайнято»" : "з назвами"}
                    </span>
                  )}
                </span>
                <button type="button" onClick={() => drop.mutate(link.id)} className={buttonClass("secondary", "sm", "flex-none px-4")}>
                  Прибрати
                </button>
              </div>
            ))}
            <div className="flex min-h-[68px] items-center gap-3 pr-3 pl-4">
              <LinkSimple size={24} className="flex-none text-muted" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block">Apple, Outlook чи інший</span>
                <span className="block text-[13px] leading-[18px] text-muted">за посиланням на календар</span>
              </span>
              <button type="button" onClick={() => setAdding(true)} className={buttonClass("secondary", "sm", "flex-none px-4")}>
                Додати
              </button>
            </div>
          </Card>
        )}
      </section>

      <section className="flex flex-none flex-col gap-2.5">
        <SectionTitle>З халабуди в телефон</SectionTitle>
        {!data ? (
          <Skeleton className="h-[68px] rounded-[22px]" />
        ) : (
          <>
            <Card>
              <ToggleRow
                on={data.apple}
                onChange={(apple) => feed.mutate({ apple, onlyMine: data.onlyMine })}
                title="Apple Календар"
                subtitle="підписка, оновлюється не миттєво"
                icon={<CalendarCheck size={24} aria-hidden="true" />}
              />
            </Card>
            {data.apple && (
              <Segmented
                label="Що піде в календар"
                options={[
                  { value: "all", label: "Усі події" },
                  { value: "mine", label: "Лише мої" },
                ]}
                value={data.onlyMine ? "mine" : "all"}
                onChange={(v) => feed.mutate({ onlyMine: v === "mine" })}
              />
            )}
          </>
        )}
      </section>

      <p className="m-0 flex flex-none items-center gap-3 rounded-[22px] bg-surface px-4 py-3.5 text-[15px] leading-5 text-muted">
        <EyeSlash size={24} weight="fill" className="flex-none text-ink" aria-hidden="true" />
        <span>Сюрприз бачить лише той, хто його готує. Решті в календар піде «зайнято».</span>
      </p>

      {adding && spaceId && <AddLink spaceId={spaceId} onClose={() => setAdding(false)} />}
    </Screen>
  );
}

/** Календар за посиланням. Сервер спершу читає його: кривого посилання не збережемо. */
function AddLink({ spaceId, onClose }: { spaceId: string; onClose: () => void }) {
  const client = useQueryClient();
  const [url, setUrl] = useState("");
  const [label, setLabel] = useState("");
  const [shareMode, setShareMode] = useState<ShareMode>("BUSY");
  const [problem, setProblem] = useState<string | null>(null);

  const add = useMutation({
    mutationFn: () =>
      api(`/spaces/${spaceId}/calendars/links`, {
        method: "POST",
        body: JSON.stringify({ url: url.trim(), label: label.trim(), shareMode }),
      }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: [spaceId] });
      onClose();
    },
    onError: () => setProblem("Не вийшло прочитати календар за цим посиланням"),
  });

  return (
    <Sheet
      title="Новий календар"
      onCancel={onClose}
      fit
      footer={
        <Button size="lg" className="w-full" disabled={!url.trim() || !label.trim() || add.isPending} onClick={() => add.mutate()}>
          Додати
        </Button>
      }
    >
      <div className="flex flex-none flex-col gap-2">
        <Field
          label="Посилання на календар"
          placeholder="webcal:// чи https://"
          inputMode="url"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setProblem(null);
          }}
        />
        <p className={`m-0 px-1 text-[13px] leading-[18px] ${problem ? "text-danger" : "text-muted"}`}>{problem ?? "Його дає календар, коли ним «діляться» чи «публікують»."}</p>
      </div>
      <Field label="Назва" placeholder="Особистий" maxLength={40} value={label} onChange={(e) => setLabel(e.target.value)} />
      <section className="flex flex-none flex-col gap-2">
        <p className="t-foot m-0 px-1">Що бачать інші</p>
        <Segmented label="Що бачать інші" options={SHARE} value={shareMode} onChange={setShareMode} />
      </section>
    </Sheet>
  );
}
