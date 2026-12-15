"use client";

import { useEffect, type ReactNode } from "react";
import { showBackButton } from "@/telegram";

/**
 * Аркуш для форм («Нова справа»). Займає екран, крім смуги згори, під якою видно темний фон.
 * У темній темі клас .sheet робить його на рівень світлішим за екран (див. tokens.css).
 * Рідна кнопка «Назад» Telegram теж закриває аркуш.
 */
export function Sheet({
  title,
  onCancel,
  cancelLabel = "Скасувати",
  headerEnd,
  footer,
  fit = false,
  children,
}: {
  title: string;
  onCancel: () => void;
  cancelLabel?: string;
  headerEnd?: ReactNode;
  footer?: ReactNode;
  /** Короткий аркуш на дві-три дії: висота за вмістом, а не на весь екран. */
  fit?: boolean;
  children: ReactNode;
}) {
  useEffect(() => showBackButton(onCancel), [onCancel]);

  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-20 flex flex-col bg-scrim">
      <div
        className={`sheet flex min-h-0 flex-col overflow-hidden rounded-t-[34px] bg-ground text-ink ${fit ? "mt-auto" : "flex-1"}`}
        style={fit ? { maxHeight: "calc(100% - 56px - var(--inset-top))" } : { marginTop: "calc(56px + var(--inset-top))" }}
      >
        <div aria-hidden="true" className="mx-auto mt-[7px] h-[5px] w-9 flex-none rounded-[3px] bg-faint opacity-50" />
        <header className="grid flex-none grid-cols-[1fr_auto_1fr] items-center px-5 pt-1 pb-1.5">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-11 cursor-pointer justify-self-start border-0 bg-transparent px-1 text-[17px] font-[450] text-ink"
          >
            {cancelLabel}
          </button>
          <h1 className="t-head m-0 text-ink">{title}</h1>
          <span className="justify-self-end">{headerEnd}</span>
        </header>
        <main className={`no-scrollbar flex min-h-0 flex-col ${fit ? "" : "flex-1"} gap-6 overflow-y-auto px-4 pt-2 pb-4`}>{children}</main>
        {footer && (
          <div className="flex-none px-4 pt-2.5" style={{ paddingBottom: "calc(30px + var(--inset-bottom))" }}>
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
