"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { Plaid } from "@/ui/avatar";
import type { TentPanel } from "@/ui/tent";
import { api, ApiError } from "../_client/api";
import { useInvite } from "../_client/data";
import { NightScreen, NightSwatches } from "./night";

// Поки не знаємо, чия халабуда, канопа просто показує кілька клаптиків без бирок.
const PLAIN: TentPanel[] = [
  { plaid: "RED", label: "" },
  { plaid: "BLUE", label: "" },
  { plaid: "GREEN", label: "" },
];

/** Людина прийшла за t.me/<бот>?startapp=<токен>: вибирає клітинку й заходить. */
export function InviteScreen({ token, hasSpace, onDone }: { token: string; hasSpace: boolean; onDone: () => void }) {
  const client = useQueryClient();
  const invite = useInvite(token);
  const [picked, setPicked] = useState<Plaid | null>(null);

  const join = useMutation({
    mutationFn: (plaid: Plaid) =>
      api<{ spaceId: string }>(`/invites/${encodeURIComponent(token)}`, { method: "POST", body: JSON.stringify({ plaid }) }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["me"] });
      onDone();
    },
    // Клітинку щойно забрав хтось інший: показуємо, які лишились.
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409) void invite.refetch();
    },
  });

  const data = invite.data;
  useEffect(() => {
    if (data?.alreadyMember) onDone();
  }, [data?.alreadyMember, onDone]);

  const away = { label: hasSpace ? "Залізти всередину" : "Поставити свою халабуду", onClick: onDone };

  if (invite.error) {
    return (
      <NightScreen
        panels={PLAIN}
        tentLabel="Халабуда"
        title="Запрошення вже не діє"
        text="Попроси нове посилання в того, хто кликав."
        action={away}
      />
    );
  }
  if (!data || data.alreadyMember) return <NightScreen panels={PLAIN} tentLabel="Халабуда" title="" text="" />;

  if (data.freePlaids.length === 0) {
    return (
      <NightScreen
        panels={data.members.map((m) => ({ plaid: m.plaid, label: m.name }))}
        tentLabel={`Халабуда ${data.spaceName}`}
        title="У халабуді вже шестеро"
        text="Клітинок більше немає: місце звільниться, коли хтось вийде."
        action={away}
      />
    );
  }

  const plaid = picked && data.freePlaids.includes(picked) ? picked : data.freePlaids[0];
  // Новий клаптик посередині, під самим світлом, як у макеті.
  const panels: TentPanel[] = data.members.map((m) => ({ plaid: m.plaid, label: m.name }));
  panels.splice(Math.ceil(panels.length / 2), 0, { plaid, label: "Ти" });

  return (
    <NightScreen
      panels={panels}
      tentLabel={`Халабуда з клаптиків: ${panels.map((p) => p.label).join(", ")}`}
      title={`${data.inviterName} кличе тебе в халабуду`}
      text="Спільні справи, покупки й кухня. Вибери клітинку, з неї пришиємо твій клаптик."
      action={{ label: "Залізти всередину", onClick: () => join.mutate(plaid), disabled: join.isPending }}
    >
      <NightSwatches plaids={data.freePlaids} value={plaid} onChange={setPicked} />
    </NightScreen>
  );
}
