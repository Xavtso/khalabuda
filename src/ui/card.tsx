import type { ComponentProps, ReactNode } from "react";

/** Біла картка 22 px. Дочірні рядки ділить тонка лінія. */
export function Card({ className = "", ...rest }: ComponentProps<"div">) {
  return <div className={`flex-none overflow-hidden rounded-[22px] bg-surface ${className}`} {...rest} />;
}

/** Заголовок розділу на екрані: «Сьогодні», «Хто зробить?». */
export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-1">
      <h2 className="t-2 m-0 text-ink">{children}</h2>
      {action}
    </div>
  );
}

interface RowProps {
  leading?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  trailing?: ReactNode;
  onClick?: () => void;
  strong?: boolean;
}

/**
 * Рядок картки: зліва позначка (кружечок, смужка, іконка), посередині назва й підпис, справа час, квиток або стрілка.
 * Висота 56, з підписом 64.
 */
export function Row({ leading, title, subtitle, trailing, onClick, strong }: RowProps) {
  const body = (
    <>
      {leading}
      <span className="min-w-0 flex-1">
        <span className={`block ${strong ? "font-semibold" : ""}`}>{title}</span>
        {subtitle && <span className="t-foot m-0 block">{subtitle}</span>}
      </span>
      {trailing}
    </>
  );
  const layout = `box-border flex w-full items-center gap-3.5 px-4 text-left ${subtitle ? "min-h-16" : "min-h-14"}`;
  return (
    <li className="shadow-[0_1px_0_var(--line)]">
      {onClick ? (
        <button type="button" onClick={onClick} className={`${layout} cursor-pointer border-0 bg-transparent text-ink`}>
          {body}
        </button>
      ) : (
        <div className={layout}>{body}</div>
      )}
    </li>
  );
}

/** Картка зі списком рядків. */
export function RowCard({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <Card>
      <ul className="m-0 list-none p-0">{children}</ul>
      {footer}
    </Card>
  );
}
