"use client";

import { CaretRight, X } from "@phosphor-icons/react";
import { useEffect, type ReactNode } from "react";
import { showBackButton } from "@/telegram";

/**
 * Аркуш знизу: назва зліва, хрестик справа, затемнення закриває. Звичайно в ньому кілька способів
 * («Новий рецепт», «Поповнити запаси») в одній картці; plain — свій вміст («Четвер, вечеря»), що гортається.
 */
export function ActionSheet({
  title,
  onClose,
  plain = false,
  bottom = plain ? 30 : 34,
  children,
}: {
  title: string;
  onClose: () => void;
  plain?: boolean;
  /** Відступ під вмістом без безпечної зони: у макетах 30 для гортаного вмісту і 34 для карток. */
  bottom?: number;
  children: ReactNode;
}) {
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
        aria-label={title}
        className="sheet no-scrollbar absolute inset-x-0 bottom-0 flex flex-col gap-3.5 overflow-y-auto rounded-t-[34px] bg-ground px-4 pt-[7px]"
        style={{ paddingBottom: `calc(${bottom}px + var(--inset-bottom))`, maxHeight: "calc(100% - 64px - var(--inset-top))" }}
      >
        <div aria-hidden="true" className="h-[5px] w-9 flex-none self-center rounded-[3px] bg-faint opacity-50" />
        <div className="flex flex-none items-center justify-between px-1">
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
        {plain ? <div className="flex flex-none flex-col gap-3.5">{children}</div> : <div className="flex-none overflow-hidden rounded-[22px] bg-surface">{children}</div>}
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
