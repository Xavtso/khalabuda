"use client";

import { CalendarBlank, CaretRight, ChatCircleText, HourglassMedium } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback } from "react";
import * as telegram from "@/telegram";
import { Avatar, PLAIDS, PlaidSwatch, PLAID_NAMES, type Plaid } from "@/ui/avatar";
import { Card, SectionTitle } from "@/ui/card";
import { ToggleRow } from "@/ui/controls";
import { Screen } from "@/ui/screen";
import { Skeleton } from "@/ui/skeleton";
import { api } from "../_client/api";
import { useCurrentSpaceId, useMe, useSpace, type Me, type SpaceView } from "../_client/data";
import type { ThemePreference } from "../_client/theme";

export default function Settings() {
  const router = useRouter();
  const client = useQueryClient();
  const me = useMe();
  const spaceId = useCurrentSpaceId();
  const space = useSpace(spaceId);
  const back = useCallback(() => router.push("/"), [router]);

  const plaid = useMutation({
    mutationFn: (next: Plaid) => api(`/spaces/${spaceId}/membership`, { method: "PATCH", body: JSON.stringify({ plaid: next }) }),
    onSettled: () => client.invalidateQueries({ queryKey: [spaceId] }),
  });

  const theme = useMutation({
    mutationFn: (next: ThemePreference) => api("/me", { method: "PATCH", body: JSON.stringify({ theme: next }) }),
    // Вигляд міняємо одразу, не чекаючи сервера.
    onMutate: (next) => {
      client.setQueryData<Me>(["me"], (old) => (old ? { ...old, user: { ...old.user, theme: next } } : old));
    },
    onSettled: () => client.invalidateQueries({ queryKey: ["me"] }),
  });

  const stats = useMutation({
    mutationFn: (statsEnabled: boolean) => api(`/spaces/${spaceId}`, { method: "PATCH", body: JSON.stringify({ statsEnabled }) }),
    onMutate: (statsEnabled) => {
      client.setQueryData<SpaceView>([spaceId, "space"], (old) => (old ? { ...old, space: { ...old.space, statsEnabled } } : old));
    },
    onSettled: () => client.invalidateQueries({ queryKey: [spaceId] }),
  });

  const leave = useMutation({
    mutationFn: () => api(`/spaces/${spaceId}/membership`, { method: "DELETE" }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["me"] });
      router.push("/");
    },
  });

  const data = space.data;
  const user = me.data?.user;
  const mine = data?.me.plaid;
  const choices = data ? PLAIDS.filter((p) => p === mine || data.freePlaids.includes(p)) : [];

  return (
    <Screen title="Налаштування" onBack={back}>
      {!data || !user ? (
        <Skeleton className="h-[148px] rounded-[22px]" />
      ) : (
        <Card className="flex flex-col gap-4 p-4">
          <div className="flex items-center gap-3.5">
            <Avatar plaid={plaid.variables ?? data.me.plaid} name={user.displayName} size={52} />
            <span className="min-w-0 flex-1">
              <span className="t-head block truncate">{user.displayName}</span>
              <span className="t-sub">твоя клітинка в халабуді</span>
            </span>
          </div>
          <div role="group" aria-label="Клітинка" className="flex gap-3">
            {choices.map((p) => (
              <PlaidSwatch
                key={p}
                plaid={p}
                selected={p === (plaid.isPending ? plaid.variables : mine)}
                label={`Клітинка: ${PLAID_NAMES[p]}`}
                onClick={() => p !== mine && plaid.mutate(p)}
              />
            ))}
          </div>
        </Card>
      )}

      <section className="flex flex-col gap-2.5">
        <SectionTitle>Вигляд</SectionTitle>
        <Card className="flex gap-3.5 px-4 pt-[18px] pb-3.5">
          {(["LIGHT", "DARK", "TELEGRAM"] as const).map((option) => (
            <ThemeOption key={option} option={option} selected={user?.theme === option} onSelect={() => theme.mutate(option)} />
          ))}
        </Card>
      </section>

      <section className="flex flex-col gap-2.5">
        <SectionTitle>Звʼязки</SectionTitle>
        <Card>
          {me.data?.bot && (
            <button
              type="button"
              onClick={() => telegram.openBotChat(me.data.bot)}
              className="box-border flex min-h-[66px] w-full cursor-pointer items-center gap-3 border-0 bg-transparent px-4 text-left text-[17px] leading-[22px] text-ink shadow-[0_1px_0_var(--line)]"
            >
              <ChatCircleText size={24} className="flex-none text-muted" aria-hidden="true" />
              <ConnectionText title="Чат із ботом" subtitle="пересилай покупки, справи, події" />
            </button>
          )}
          <Link href="/calendars?from=settings" className="flex min-h-[66px] items-center gap-3 px-4 text-[17px] leading-[22px] text-ink no-underline shadow-[0_1px_0_var(--line)]">
            <CalendarBlank size={24} className="flex-none text-muted" aria-hidden="true" />
            <ConnectionText title="Календарі" subtitle="Google, Apple, Outlook" />
          </Link>
          <Link href="/kitchen/shelf-life?from=settings" className="flex min-h-[66px] items-center gap-3 px-4 text-[17px] leading-[22px] text-ink no-underline">
            <HourglassMedium size={24} className="flex-none text-muted" aria-hidden="true" />
            <ConnectionText title="Терміни продуктів" subtitle="за скільки днів нагадувати" />
          </Link>
        </Card>
      </section>

      <section className="flex flex-col gap-2.5">
        <SectionTitle>Халабуда</SectionTitle>
        <Card>
          <Link href="/family" className="flex min-h-[58px] items-center gap-3 px-4 text-ink no-underline shadow-[0_1px_0_var(--line)]">
            <span className="flex-1">Хто в халабуді</span>
            <span className="t-sub">{data?.members.length ?? ""}</span>
            <CaretRight size={18} weight="bold" className="text-faint" aria-hidden="true" />
          </Link>
          {data && (
            <div className="shadow-[0_1px_0_var(--line)]">
              <ToggleRow
                on={data.space.statsEnabled}
                onChange={(on) => stats.mutate(on)}
                title="Статистика"
                subtitle="хто скільки зробив, бачать усі"
              />
            </div>
          )}
          <button
            type="button"
            disabled={leave.isPending || !spaceId}
            onClick={async () => {
              if (await telegram.confirm("Вийти з халабуди?")) leave.mutate();
            }}
            className="box-border min-h-[58px] w-full cursor-pointer border-0 bg-transparent px-4 text-left text-[17px] leading-[22px] text-danger disabled:opacity-60"
          >
            Вийти з халабуди
          </button>
        </Card>
      </section>
    </Screen>
  );
}

/** Назва й дрібний підпис у рядку «Звʼязків», стрілка справа. */
function ConnectionText({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <>
      <span className="flex-1">
        <span className="block">{title}</span>
        <span className="block text-[13px] leading-[18px] text-muted">{subtitle}</span>
      </span>
      <CaretRight size={18} weight="bold" className="flex-none text-faint" aria-hidden="true" />
    </>
  );
}

const LABELS: Record<ThemePreference, string> = { LIGHT: "Світла", DARK: "Темна", TELEGRAM: "Як у Telegram" };

/** Мініатюра теми. Кожна половинка бере кольори своєї теми через data-theme. */
function ThemeOption({ option, selected, onSelect }: { option: ThemePreference; selected: boolean; onSelect: () => void }) {
  const halves: ("light" | "dark")[] = option === "LIGHT" ? ["light"] : option === "DARK" ? ["dark"] : ["light", "dark"];
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className="flex min-w-0 flex-1 cursor-pointer flex-col items-center gap-2 border-0 bg-transparent p-0 text-ink"
    >
      <span
        aria-hidden="true"
        className="flex h-[108px] w-full overflow-hidden rounded-[18px]"
        style={{
          boxShadow: `0 0 0 2px var(--surface), 0 0 0 5px ${selected ? "var(--ink)" : "transparent"}, 0 0 0 1px var(--line)`,
        }}
      >
        {halves.map((scheme) => (
          <span key={scheme} data-theme={scheme} className="flex min-w-0 flex-1 flex-col gap-[5px] bg-ground px-[7px]">
            <span className="-mx-[7px] flex h-[22px]">
              <span className="plaid plaid-red flex-1 rounded-b-[8px]" />
              <span className="plaid plaid-blue flex-1 rounded-b-[8px]" />
            </span>
            <span className="mt-1 h-[7px] w-3/5 rounded-[4px] bg-ink" />
            <span className={`h-[22px] rounded-[7px] ${scheme === "light" ? "bg-surface" : "bg-fill"}`} />
            <span className={`h-[22px] rounded-[7px] ${scheme === "light" ? "bg-surface" : "bg-fill"}`} />
          </span>
        ))}
      </span>
      <span className="text-[15px] leading-5 font-semibold">{LABELS[option]}</span>
    </button>
  );
}
