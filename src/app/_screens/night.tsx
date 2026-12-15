"use client";

import type { ReactNode } from "react";
import { PlaidSwatch, PLAID_NAMES, type Plaid } from "@/ui/avatar";
import { Tent, type TentPanel } from "@/ui/tent";
import { useChromeTint } from "../_client/theme";

/** Темний екран входу: запрошення, перший запуск. Канопа згори, текст і головна кнопка знизу. */
export function NightScreen({
  panels,
  tentLabel,
  title,
  text,
  action,
  children,
}: {
  panels: TentPanel[];
  tentLabel: string;
  title: string;
  text: string;
  action?: { label: string; onClick: () => void; disabled?: boolean };
  children?: ReactNode;
}) {
  useChromeTint("--night");
  return (
    <div className="flex min-h-dvh flex-col bg-night text-white">
      <Tent panels={panels} label={tentLabel} />
      <div className="relative -mt-6 flex flex-1 flex-col px-6" style={{ paddingBottom: "calc(34px + var(--inset-bottom))" }}>
        <h1 className="m-0 text-[34px] leading-[39px] font-[750] tracking-[-0.02em]">{title}</h1>
        <p className="mt-2.5 mb-0 text-[17px] leading-6 text-nightsub">{text}</p>
        {children}
        <span className="min-h-6 flex-1" />
        {action && (
          <button
            type="button"
            onClick={action.onClick}
            disabled={action.disabled}
            className="box-border flex min-h-14 cursor-pointer items-center justify-center rounded-[28px] border-0 bg-white px-[22px] text-[17px] leading-[22px] font-semibold text-shade disabled:cursor-default disabled:opacity-60"
          >
            {action.label}
          </button>
        )}
      </div>
    </div>
  );
}

/** Ряд клітинок на темному тлі. Шість не влазять по 60, тож вони стискаються під ширину екрана. */
export function NightSwatches({ plaids, value, onChange }: { plaids: Plaid[]; value: Plaid | null; onChange: (plaid: Plaid) => void }) {
  const size = `min(60px, calc((100vw - 48px - ${plaids.length - 1} * 12px) / ${plaids.length}))`;
  return (
    <div role="group" aria-label="Клітинка" className="mt-6 flex gap-3 p-[3px]">
      {plaids.map((plaid) => (
        <PlaidSwatch
          key={plaid}
          tone="night"
          plaid={plaid}
          size={size}
          selected={plaid === value}
          label={`Клітинка: ${PLAID_NAMES[plaid]}`}
          onClick={() => onChange(plaid)}
        />
      ))}
    </div>
  );
}
