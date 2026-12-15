"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { PLAIDS, type Plaid } from "@/ui/avatar";
import { Field } from "@/ui/field";
import { api } from "../_client/api";
import { NightScreen, NightSwatches } from "./night";

const NAME_MAX = 40;

/** Перший запуск без запрошення: назва халабуди й своя клітинка, за зразком запрошення. */
export function FirstRun() {
  const client = useQueryClient();
  const [name, setName] = useState("Халабуда");
  const [plaid, setPlaid] = useState<Plaid>("RED");
  // id від клієнта: подвійне натискання поверне ту саму халабуду, а не поставить другу.
  const [id] = useState(() => crypto.randomUUID());

  const create = useMutation({
    mutationFn: () => api<{ id: string }>("/spaces", { method: "POST", body: JSON.stringify({ id, name: name.trim(), plaid }) }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["me"] }),
  });

  return (
    <NightScreen
      panels={[{ plaid, label: "Ти" }]}
      tentLabel="Твій клаптик"
      title="Поставити халабуду"
      text="Спільні справи, покупки й кухня. Дай халабуді імʼя й вибери клітинку, з неї пришиємо твій клаптик."
      action={{ label: "Залізти всередину", onClick: () => create.mutate(), disabled: !name.trim() || create.isPending }}
    >
      <Field
        label="Назва халабуди"
        look="title"
        className="mt-6"
        value={name}
        maxLength={NAME_MAX}
        onChange={(e) => setName(e.target.value)}
      />
      <NightSwatches plaids={PLAIDS} value={plaid} onChange={setPlaid} />
    </NightScreen>
  );
}
