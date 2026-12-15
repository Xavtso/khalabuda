"use client";

import { useQuery } from "@tanstack/react-query";
import type { Plaid } from "@/ui/avatar";
import { api, ApiError } from "./api";
import type { ThemePreference } from "./theme";

export type Role = "OWNER" | "ADULT" | "CHILD";

export interface Me {
  user: { id: string; displayName: string; theme: ThemePreference };
  spaces: { id: string; name: string; timezone: string; role: Role; plaid: Plaid }[];
}

export interface SpaceView {
  space: { id: string; name: string; timezone: string };
  me: { id: string; role: Role; plaid: Plaid };
  members: { id: string; displayName: string; plaid: Plaid; role: Role; isMe: boolean }[];
  freePlaids: Plaid[];
}

export interface InvitePreview {
  spaceId: string;
  spaceName: string;
  inviterName: string;
  alreadyMember: boolean;
  members: { name: string; plaid: Plaid }[];
  freePlaids: Plaid[];
}

export function useMe() {
  return useQuery({ queryKey: ["me"], queryFn: () => api<Me>("/me") });
}

/** Халабуда, яку показуємо: та, куди людина зайшла останньою (сервер віддає її першою). */
export function useCurrentSpaceId(): string | undefined {
  return useMe().data?.spaces[0]?.id;
}

// Ключ даних халабуди завжди починається зі spaceId: зміна скидає лише свої ключі.
export function useSpace(spaceId: string | undefined) {
  return useQuery({
    queryKey: [spaceId, "space"],
    queryFn: () => api<SpaceView>(`/spaces/${spaceId}`),
    enabled: !!spaceId,
  });
}

export function useInvite(token: string) {
  return useQuery({
    queryKey: ["invite", token],
    queryFn: () => api<InvitePreview>(`/invites/${encodeURIComponent(token)}`),
    enabled: !!token,
    // Прострочене не оживе від повтору, а 10-секундне опитування тут лише показувало б нові клаптики.
    retry: (count, error) => !(error instanceof ApiError) && count < 2,
  });
}
