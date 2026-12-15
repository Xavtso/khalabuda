"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { api, ApiError, NetworkError } from "./api";
import type { BoughtResult, ShoppingItemView } from "./data";
import { byGender } from "./people";

// У магазині мережа то є, то немає: пробуємо ще кілька разів із паузами, а без мережі TanStack чекає, поки вона зʼявиться.
const RETRIES = 5;
const MAX_DELAY_MS = 15_000;

/**
 * «Куплено» і «Повернути». Позначка видна одразу: поверх даних із сервера лежить своя, доки запит не закінчиться.
 * Опитування раз на 10 с її не перебиває. Не вийшло — позначка зникає, а `onProblem` пояснює чому.
 */
export function useBought(spaceId: string | undefined, onProblem: (text: string) => void) {
  const client = useQueryClient();
  const [marks, setMarks] = useState<Record<string, boolean>>({});

  const mutation = useMutation({
    mutationFn: ({ id, bought }: { id: string; bought: boolean }) =>
      api<BoughtResult>(`/spaces/${spaceId}/shopping/${id}/bought`, { method: "POST", body: JSON.stringify({ bought }) }),
    retry: (count, error) => error instanceof NetworkError && count < RETRIES,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, MAX_DELAY_MS),
  });
  const { mutateAsync } = mutation;

  const toggle = useCallback(
    (item: ShoppingItemView, bought: boolean) => {
      setMarks((m) => ({ ...m, [item.id]: bought }));
      mutateAsync({ id: item.id, bought })
        .then((result) => {
          if (result.state === "already" && result.by) {
            onProblem(`«${item.name}» уже ${byGender(result.by.name, "купив", "купила")} ${result.by.name}`);
          }
        })
        .catch((error: unknown) => {
          if (error instanceof ApiError && error.status === 404) onProblem(`«${item.name}» уже прибрали зі списку`);
          else if (error instanceof NetworkError) onProblem(`Не вийшло позначити «${item.name}»: немає звʼязку`);
          else onProblem(`Не вийшло позначити «${item.name}». Спробуй ще раз`);
        })
        .finally(async () => {
          await client.invalidateQueries({ queryKey: [spaceId, "shopping"] });
          setMarks((m) => {
            const rest = { ...m };
            delete rest[item.id];
            return rest;
          });
        });
    },
    [client, mutateAsync, onProblem, spaceId],
  );

  return { marks, toggle };
}
