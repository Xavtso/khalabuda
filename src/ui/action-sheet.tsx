"use client";

import { CaretRight, X } from "@phosphor-icons/react";
import { useEffect, type ReactNode } from "react";
import { showBackButton } from "@/telegram";

/**
 * Короткий аркуш знизу з кількома способами («Новий рецепт», «Поповнити запаси»):
 * назва зліва, хрестик справа, затемнення закриває.
 */
export function ActionSheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => showBackButton(onClose), [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-20">
      <button
        type="button"
        aria-label="Закрити"
        onClick={onClose}
        className="absolute inset-0 cursor-default border-0 p-0"
        // Сторінку під аркушем видно: це короткий вибір, а не окремий екран.
        style={{ background: "color-mix(in srgb, var(--shade) 50%, transparent)" }}
      />
      <section
        className="sheet absolute inset-x-0 bottom-0 flex flex-col gap-3.5 rounded-t-[34px] bg-ground px-4 pt-[7px]"
        style={{ paddingBottom: "calc(34px + var(--inset-bottom))" }}
      >
        <div aria-hidden="true" className="h-[5px] w-9 self-center rounded-[3px] bg-faint opacity-50" />
        <div className="flex items-center justify-between px-1">
          <h1 className="t-2 m-0 text-ink">{title}</h1>
          <button
            type="button"
            aria-label="Закрити"
            onClick={onClose}
            className="box-border flex size-11 flex-none cursor-pointer items-center justify-center rounded-full border-0 bg-fill p-0 text-ink"
          >
            <X size={20} weight="bold" aria-hidden="true" />
          </button>
        </div>
        <div className="flex-none overflow-hidden rounded-[22px] bg-surface">{children}</div>
      </section>
    </div>
  );
}

/** Спосіб в аркуші: іконка в сірому квадраті, назва, підпис і стрілка. */
export function ActionRow({
  icon,
  title,
  subtitle,
  onClick,
  disabled,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="box-border flex min-h-[76px] w-full cursor-pointer items-center gap-3.5 border-0 bg-transparent px-4 py-3 text-left text-ink shadow-[0_1px_0_var(--line)] disabled:opacity-50"
    >
      <span className="flex size-[46px] flex-none items-center justify-center rounded-[14px] bg-fill">{icon}</span>
      <span className="flex min-w-0 flex-1 flex-col gap-px">
        <span className="text-[17px] leading-[22px] font-semibold">{title}</span>
        <span className="t-sub">{subtitle}</span>
      </span>
      <CaretRight size={18} weight="bold" className="flex-none text-faint" aria-hidden="true" />
    </button>
  );
}
