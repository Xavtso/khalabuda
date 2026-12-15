"use client";

import { useEffect, type ReactNode } from "react";
import { showBackButton } from "@/telegram";

/**
 * Вкладений екран («Свої», «Налаштування»): назва по центру, а «назад» — рідна кнопка Telegram.
 * Кружечок зі стрілкою з макета не малюємо: інакше «назад» на Android закрив би застосунок.
 */
export function Screen({ title, onBack, children }: { title: string; onBack: () => void; children: ReactNode }) {
  useEffect(() => showBackButton(onBack), [onBack]);
  return (
    <div className="flex min-h-dvh flex-col bg-ground text-ink">
      <header
        className="flex min-h-11 flex-none items-center justify-center px-4 pb-2"
        style={{ paddingTop: "calc(12px + var(--inset-top))" }}
      >
        <h1 className="t-head m-0">{title}</h1>
      </header>
      <main
        className="flex flex-1 flex-col gap-[26px] px-4 pt-2"
        style={{ paddingBottom: "calc(34px + var(--inset-bottom))" }}
      >
        {children}
      </main>
    </div>
  );
}
