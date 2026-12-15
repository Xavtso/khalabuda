"use client";

import { CaretRight, UserPlus } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useState, type CSSProperties } from "react";
import * as telegram from "@/telegram";
import { Avatar, plaidClass } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Card } from "@/ui/card";
import { Segmented } from "@/ui/controls";
import { Screen } from "@/ui/screen";
import { Sheet } from "@/ui/sheet";
import { SkeletonRows } from "@/ui/skeleton";
import { DebtTicket } from "@/ui/ticket";
import { api } from "../_client/api";
import { useCurrentSpaceId, useRewards, useSpace, useStats, useTaskAction, type RewardTicket, type SpaceView } from "../_client/data";
import { byGender, dative, memberNote } from "../_client/people";

type Member = SpaceView["members"][number];

export default function Family() {
  const router = useRouter();
  const spaceId = useCurrentSpaceId();
  const space = useSpace(spaceId);
  const [editingId, setEditingId] = useState<string | null>(null);
  const back = useCallback(() => router.push("/"), [router]);

  const invite = useMutation({
    mutationFn: () => api<{ link: string }>(`/spaces/${spaceId}/invites`, { method: "POST" }),
    onSuccess: ({ link }) => telegram.shareLink(link),
  });

  const data = space.data;
  // Дитина не запрошує й не міняє ролей (4.1): кнопок для неї немає, сервер теж не пустить.
  const adult = data && data.me.role !== "CHILD";
  const canManage = (m: Member) => adult && !m.isMe && m.role !== "OWNER";
  // Зі свіжого списку: людина вийшла, поки аркуш відкритий, і він сам закривається.
  const editing = data?.members.find((m) => m.id === editingId && canManage(m));

  return (
    <Screen title="Свої" onBack={back}>
      {!data ? (
        <SkeletonRows rows={3} />
      ) : (
        <Card>
          <ul className="m-0 list-none p-0">
            {data.members.map((m) => {
              const note = memberNote(m);
              const body = (
                <>
                  <Avatar plaid={m.plaid} name={m.displayName} size={44} />
                  <span className="min-w-0 flex-1">
                    <span className="t-head block truncate">{m.displayName}</span>
                    {note && <span className="t-sub block">{note}</span>}
                  </span>
                </>
              );
              const row = "box-border flex min-h-[68px] w-full items-center gap-3.5 px-4 text-left";
              return (
                <li key={m.id} className="shadow-[0_1px_0_var(--line)]">
                  {canManage(m) ? (
                    <button type="button" onClick={() => setEditingId(m.id)} className={`${row} cursor-pointer border-0 bg-transparent text-ink`}>
                      {body}
                    </button>
                  ) : (
                    <div className={row}>{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
          {adult && (
            <button
              type="button"
              onClick={() => invite.mutate()}
              disabled={invite.isPending}
              className="box-border flex min-h-14 w-full cursor-pointer items-center gap-3.5 border-0 bg-transparent px-4 text-left text-[17px] leading-[22px] font-semibold text-ink disabled:opacity-60"
            >
              <span className="flex w-11 justify-center">
                <UserPlus size={26} />
              </span>
              Покликати ще когось
            </button>
          )}
        </Card>
      )}
      {data?.space.statsEnabled && spaceId && <WeekShare spaceId={spaceId} />}
      {data && spaceId && <Debts spaceId={spaceId} me={data.members.find((m) => m.isMe)} />}
      {editing && spaceId && (
        <MemberSheet key={editing.id} spaceId={spaceId} member={editing} onClose={() => setEditingId(null)} />
      )}
    </Screen>
  );
}

/** Рядок «Хто скільки зробив»: смужка часток за тиждень, веде на статистику. */
function WeekShare({ spaceId }: { spaceId: string }) {
  const stats = useStats(spaceId, "week");
  const people = stats.data?.people ?? [];
  const sum = people.reduce((a, p) => a + p.total, 0);
  return (
    <Link href="/family/stats" className="flex flex-none flex-col gap-3 rounded-[22px] bg-surface px-4 pt-3.5 pb-4 text-ink no-underline">
      <span className="flex items-center gap-2">
        <span className="t-head flex-1">Хто скільки зробив</span>
        <span className="t-sub">за тиждень</span>
        <CaretRight size={18} weight="bold" className="flex-none text-faint" aria-hidden="true" />
      </span>
      <span aria-hidden="true" className="flex h-[22px] gap-[3px]">
        {people.map((p) => {
          // Поки ніхто нічого не зробив, смужка ділиться порівну.
          const share = sum ? p.total : 1;
          return share ? (
            <span
              key={p.id}
              className={`${p.plaid ? plaidClass(p.plaid) : "bg-fill"} rounded-[7px]`}
              style={{ flex: share, "--s": 0.6 } as CSSProperties}
            />
          ) : null;
        })}
      </span>
    </Link>
  );
}

/** Роль і «прибрати»: у макетах цього немає, зроблено з аркуша й перемикача сегментів. */
function MemberSheet({ spaceId, member, onClose }: { spaceId: string; member: Member; onClose: () => void }) {
  const client = useQueryClient();
  const [role, setRole] = useState<"ADULT" | "CHILD">(member.role === "CHILD" ? "CHILD" : "ADULT");
  const refresh = () => client.invalidateQueries({ queryKey: [spaceId] });

  const save = useMutation({
    mutationFn: (next: "ADULT" | "CHILD") =>
      api(`/spaces/${spaceId}/members/${member.id}`, { method: "PATCH", body: JSON.stringify({ role: next }) }),
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: () => api(`/spaces/${spaceId}/members/${member.id}`, { method: "DELETE" }),
    onSuccess: async () => {
      await refresh();
      onClose();
    },
  });

  return (
    <Sheet
      title={member.displayName}
      onCancel={onClose}
      cancelLabel="Закрити"
      fit
      footer={
        <Button
          variant="danger"
          size="lg"
          className="w-full"
          disabled={remove.isPending}
          onClick={async () => {
            if (await telegram.confirm(`Прибрати ${member.displayName} з халабуди?`)) remove.mutate();
          }}
        >
          Прибрати з халабуди
        </Button>
      }
    >
      <Segmented
        label="Роль"
        value={role}
        onChange={(next) => {
          setRole(next);
          save.mutate(next);
        }}
        options={[
          { value: "ADULT", label: "Дорослий" },
          { value: "CHILD", label: "Дитина" },
        ]}
      />
    </Sheet>
  );
}

/**
 * «Тобі винні» й «Ти винен»: нагороди за зроблене, які ще не віддали.
 * Після «Отримав» квиток лишається з «Готово», доки людина на екрані, щоб було видно, що натиснулось.
 */
function Debts({ spaceId, me }: { spaceId: string; me: Member | undefined }) {
  const myName = me?.displayName ?? "";
  const rewards = useRewards(spaceId);
  const action = useTaskAction(spaceId);
  const [settled, setSettled] = useState<{ owedToMe: RewardTicket[]; iOwe: RewardTicket[] }>({ owedToMe: [], iOwe: [] });
  if (!rewards.data) return null;

  const keep = (fresh: RewardTicket[], gone: RewardTicket[]) => [...fresh, ...gone.filter((g) => !fresh.some((f) => f.taskId === g.taskId))];
  const owedToMe = keep(rewards.data.owedToMe, settled.owedToMe);
  const iOwe = keep(rewards.data.iOwe, settled.iOwe);
  const done = (side: "owedToMe" | "iOwe", ticket: RewardTicket) =>
    settled[side].some((t) => t.taskId === ticket.taskId);
  const settle = (side: "owedToMe" | "iOwe", ticket: RewardTicket) =>
    action.mutate(
      { taskId: ticket.taskId, action: "rewardGiven" },
      { onSuccess: () => setSettled((s) => ({ ...s, [side]: [...s[side], ticket] })) },
    );

  return (
    <>
      {owedToMe.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="t-2 m-0 px-1">Тобі винні</h2>
          <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
            {owedToMe.map((t) => (
              <DebtTicket
                key={t.taskId}
                person={t.person}
                reward={t.reward}
                note={`за «${t.title}»`}
                action={{
                  label: done("owedToMe", t) ? "Готово" : byGender(myName, "Отримав", "Отримала"),
                  disabled: done("owedToMe", t) || action.isPending,
                  onClick: () => settle("owedToMe", t),
                }}
              />
            ))}
          </ul>
        </section>
      )}
      {iOwe.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="t-2 m-0 px-1">{byGender(myName, "Ти винен", "Ти винна")}</h2>
          <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
            {iOwe.map((t) => (
              <DebtTicket
                key={t.taskId}
                // На корінці «Ти винен» — сам боржник, як у макеті.
                person={{ name: myName, plaid: me?.plaid ?? null }}
                reward={t.reward}
                note={`${dative(t.person.name)} за «${t.title}»`}
                action={{
                  label: done("iOwe", t) ? "Готово" : byGender(myName, "Віддав", "Віддала"),
                  disabled: done("iOwe", t) || action.isPending,
                  onClick: () => settle("iOwe", t),
                }}
              />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
