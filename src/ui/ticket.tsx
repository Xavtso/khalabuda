import type { CSSProperties, ReactNode } from "react";

// Півкруглі вирізи з боків, як у квитка.
const NOTCH =
  "radial-gradient(circle 4.5px at 0 50%, transparent 97%, black) 0 0 / 51% 100% no-repeat, radial-gradient(circle 4.5px at 100% 50%, transparent 97%, black) 100% 0 / 51% 100% no-repeat";

/** Квиток нагороди: «цьом», «сирники». Висота 28. */
export function RewardTicket({ children }: { children: ReactNode }) {
  return (
    <span
      className="box-border h-7 flex-none rounded-[7px] bg-gold px-[13px] text-[14px] leading-7 font-[650] whitespace-nowrap text-goldink"
      style={{ WebkitMask: NOTCH, mask: NOTCH } as CSSProperties}
    >
      {children}
    </span>
  );
}
