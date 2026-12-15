"use client";

import { UserPlus } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import * as telegram from "@/telegram";
import { Avatar } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Card } from "@/ui/card";
import { Segmented } from "@/ui/controls";
import { Screen } from "@/ui/screen";
import { Sheet } from "@/ui/sheet";
import { SkeletonRows } from "@/ui/skeleton";
import { api } from "../_client/api";
import { useCurrentSpaceId, useSpace, type SpaceView } from "../_client/data";
import { memberNote } from "../_client/people";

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
      {editing && spaceId && (
        <MemberSheet key={editing.id} spaceId={spaceId} member={editing} onClose={() => setEditingId(null)} />
      )}
    </Screen>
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
