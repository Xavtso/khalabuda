"use client";

import { Minus, Plus } from "@phosphor-icons/react";
import type { ReactNode } from "react";

/** Чип: вибір одного з кількох («Сьогодні», «Завтра») або підказка («Винести сміття»). */
export function Chip({
  children,
  selected,
  suggestion,
  onClick,
  icon,
}: {
  children: ReactNode;
  selected?: boolean;
  suggestion?: boolean;
  onClick?: () => void;
  icon?: ReactNode;
}) {
  const colors = selected ? "bg-ink text-inv" : suggestion ? "bg-fill text-ink" : "bg-chip text-ink";
  return (
    <button
      type="button"
      aria-pressed={suggestion ? undefined : !!selected}
      onClick={onClick}
      className={`box-border flex min-h-11 flex-none cursor-pointer items-center justify-center gap-[7px] rounded-[22px] border-0 text-[16px] leading-5 font-[550] whitespace-nowrap ${icon ? "pr-4 pl-2.5" : "px-4"} ${colors}`}
    >
      {icon}
      {children}
    </button>
  );
}

/** Рядок чипів, що гортається вбік і виходить за поля екрана. */
export function ChipRow({ children }: { children: ReactNode }) {
  return <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">{children}</div>;
}

/** Перемикач сегментів: «Один раз / Повторювати». */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-[25px] bg-fill p-[3px]">
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(option.value)}
            className={`min-h-11 flex-1 cursor-pointer rounded-[22px] border-0 text-center text-[15px] font-semibold ${on ? "bg-segsel text-ink" : "bg-transparent text-muted"}`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** Степер кількості: − 2 +. */
export function Stepper({
  value,
  onChange,
  min = 1,
  max = 99,
}: {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
}) {
  const button = "box-border flex size-11 flex-none cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-ink disabled:opacity-40";
  return (
    <div className="flex flex-none items-center rounded-[22px] bg-surface">
      <button type="button" aria-label="Менше" className={button} disabled={value <= min} onClick={() => onChange(value - 1)}>
        <Minus size={18} weight="bold" aria-hidden="true" />
      </button>
      <span aria-live="polite" className="min-w-[26px] text-center text-[19px] font-bold">
        {value}
      </span>
      <button type="button" aria-label="Більше" className={button} disabled={value >= max} onClick={() => onChange(value + 1)}>
        <Plus size={18} weight="bold" aria-hidden="true" />
      </button>
    </div>
  );
}

/** Тумблер 52×32. */
export function Toggle({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`box-border flex h-8 w-[52px] flex-none rounded-2xl p-[3px] transition-colors ${on ? "justify-end bg-toggle" : "justify-start bg-off"}`}
    >
      <span className="size-[26px] rounded-full bg-white shadow-[0_1px_3px_color-mix(in_srgb,var(--shade)_30%,transparent)]" />
    </span>
  );
}

/** Рядок із тумблером: «По черзі — щоразу хтось інший». */
export function ToggleRow({
  on,
  onChange,
  title,
  subtitle,
  icon,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  title: string;
  subtitle?: string;
  icon?: ReactNode;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className={`box-border flex w-full cursor-pointer items-center gap-3 border-0 bg-transparent px-4 text-left text-ink ${subtitle ? "min-h-[66px]" : "min-h-14"}`}
    >
      {icon && <span className="flex text-muted">{icon}</span>}
      <span className="flex-1">
        <span className="block">{title}</span>
        {subtitle && <span className="t-foot m-0">{subtitle}</span>}
      </span>
      <Toggle on={on} />
    </button>
  );
}

/** Степер у сірій пігулці: − «3 дні» +. Для днів і порцій, де значення — текст, а не число. */
export function PillStepper({
  text,
  onLess,
  onMore,
  lessLabel,
  moreLabel,
  canLess = true,
  canMore = true,
  width = 64,
}: {
  text: string;
  onLess: () => void;
  onMore: () => void;
  lessLabel: string;
  moreLabel: string;
  canLess?: boolean;
  canMore?: boolean;
  width?: number;
}) {
  const button = "box-border flex size-11 flex-none cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-ink disabled:opacity-40";
  return (
    <div className="flex flex-none items-center rounded-[22px] bg-fill">
      <button type="button" aria-label={lessLabel} className={button} disabled={!canLess} onClick={onLess}>
        <Minus size={18} weight="bold" aria-hidden="true" />
      </button>
      <span aria-live="polite" className="text-center text-[15px] leading-5 font-[650] whitespace-nowrap" style={{ minWidth: width }}>
        {text}
      </span>
      <button type="button" aria-label={moreLabel} className={button} disabled={!canMore} onClick={onMore}>
        <Plus size={18} weight="bold" aria-hidden="true" />
      </button>
    </div>
  );
}
