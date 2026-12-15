"use client";

import { useQuery } from "@tanstack/react-query";
import type { Plaid } from "@/ui/avatar";
import { api } from "./api";

export interface Me {
  user: { id: string; displayName: string; theme: "TELEGRAM" | "LIGHT" | "DARK" };
  spaces: { id: string; name: string; timezone: string; role: string; plaid: Plaid }[];
}

export interface SpaceView {
  space: { id: string; name: string; timezone: string };
  members: { id: string; displayName: string; plaid: Plaid; role: string; isMe: boolean }[];
}

export function useMe() {
  return useQuery({ queryKey: ["me"], queryFn: () => api<Me>("/me") });
}

// Ключ даних халабуди завжди починається зі spaceId: зміна скидає лише свої ключі.
export function useSpace(spaceId: string | undefined) {
  return useQuery({
    queryKey: [spaceId, "space"],
    queryFn: () => api<SpaceView>(`/spaces/${spaceId}`),
    enabled: !!spaceId,
  });
}
