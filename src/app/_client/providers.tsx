"use client";

import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import Image from "next/image";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { Button } from "@/ui/button";
import * as telegram from "@/telegram";
import { NetworkError, SessionError } from "./api";
import { useMe } from "./data";
import { useTelegramTheme, useThemePreference } from "./theme";

// Дані оновлюємо опитуванням раз на 10 с, доки екран відкритий: у webview це надійніше за вебсокети.
const POLL_MS = 10_000;

function makeClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        refetchInterval: POLL_MS,
        refetchIntervalInBackground: false,
        retry: (count, error) => !(error instanceof SessionError) && count < 2,
        staleTime: 5_000,
      },
    },
  });
}

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(makeClient);
  useTelegramTheme();
  return (
    <QueryClientProvider client={client}>
      <OfflineBar />
      <PreferenceSync />
      <SplashUntilSettled />
      <SessionGate>{children}</SessionGate>
    </QueryClientProvider>
  );
}

function PreferenceSync() {
  const me = useMe();
  useThemePreference(me.data?.user.theme);
  const signedIn = !!me.data;
  useEffect(() => {
    if (signedIn) telegram.askWriteAccess();
  }, [signedIn]);
  return null;
}

// Довше не тримаємо: краще показати застосунок без даних, ніж вічний екран запуску.
const SPLASH_MAX_MS = 4_000;

/**
 * Екран запуску Telegram зникає, коли перший екран дочекався своїх даних.
 * Запити йдуть ланцюжком (спершу «хто я», далі дані халабуди), тож тишу перевіряємо через два кадри:
 * за цей час React малює відповідь і запускає наступний запит.
 */
function SplashUntilSettled() {
  const client = useQueryClient();
  useEffect(() => {
    let frame = 0;
    let finished = false;
    const cache = client.getQueryCache();
    const finish = () => {
      if (finished) return;
      finished = true;
      unsubscribe();
      clearTimeout(fallback);
      telegram.ready();
    };
    const check = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          if (cache.getAll().length > 0 && client.isFetching() === 0) finish();
        });
      });
    };
    const unsubscribe = cache.subscribe(check);
    const fallback = setTimeout(finish, SPLASH_MAX_MS);
    check();
    return () => {
      unsubscribe();
      clearTimeout(fallback);
      cancelAnimationFrame(frame);
    };
  }, [client]);
  return null;
}

const subscribeOnline = (notify: () => void) => {
  window.addEventListener("online", notify);
  window.addEventListener("offline", notify);
  return () => {
    window.removeEventListener("online", notify);
    window.removeEventListener("offline", notify);
  };
};

/** «Немає звʼязку» вгорі; останні дані лишаються видимими під ним. */
function OfflineBar() {
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const unreachable = useUnreachable();
  if (online && !unreachable) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-0 z-30 bg-toast py-2 text-center text-[15px] leading-5 text-white"
      style={{ top: "var(--inset-top)" }}
    >
      Немає звʼязку
    </div>
  );
}

/** Останній запит не дійшов до сервера. Наступна вдала відповідь ховає рядок. */
function useUnreachable(): boolean {
  const client = useQueryClient();
  const [unreachable, setUnreachable] = useState(false);
  useEffect(() => {
    return client.getQueryCache().subscribe((event) => {
      if (event.type !== "updated") return;
      if (event.action.type === "success") setUnreachable(false);
      if (event.action.type === "error") setUnreachable(event.action.error instanceof NetworkError);
    });
  }, [client]);
  return unreachable;
}

/** Сесія скінчилась чи застосунок відкрили не з Telegram: замість екранів одне повідомлення. */
function SessionGate({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const [reason, setReason] = useState<SessionError["reason"] | null>(null);

  useEffect(() => {
    return client.getQueryCache().subscribe((event) => {
      const error = event.query.state.error;
      if (error instanceof SessionError) setReason(error.reason);
    });
  }, [client]);

  if (!reason) return children;
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-8 text-center">
      <Image src="/brand/mark.svg" alt="" width={116} height={105} unoptimized priority />
      <h1 className="t-2 m-0">Відкрий халабуду ще раз</h1>
      {reason === "expired" && telegram.isInTelegram() && (
        <Button size="lg" onClick={() => telegram.close()}>
          Закрити
        </Button>
      )}
    </main>
  );
}
