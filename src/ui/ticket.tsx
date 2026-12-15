import type { CSSProperties, ReactNode } from "react";
import { Avatar, plaidClass, type Plaid } from "./avatar";

// Півкруглі вирізи з боків, як у квитка.
const notch = (radius: number) =>
  `radial-gradient(circle ${radius}px at 0 50%, transparent 97%, black) 0 0 / 51% 100% no-repeat, radial-gradient(circle ${radius}px at 100% 50%, transparent 97%, black) 100% 0 / 51% 100% no-repeat`;

const masked = (radius: number) => ({ WebkitMask: notch(radius), mask: notch(radius) }) as CSSProperties;

/** Квиток нагороди: «цьом», «сирники». Висота 28. */
export function RewardTicket({ children }: { children: ReactNode }) {
  return (
    <span
      className="box-border h-7 flex-none rounded-[7px] bg-gold px-[13px] text-[14px] leading-7 font-[650] whitespace-nowrap text-goldink"
      style={masked(4.5)}
    >
      {children}
    </span>
  );
}

/** Корінець квитка в клітинку того, від кого нагорода. Хто вийшов — сірий. */
function Stub({ plaid, width, border, children }: { plaid: Plaid | null; width: number; border: number; children?: ReactNode }) {
  return (
    <span
      aria-hidden={children ? undefined : true}
      className={`${plaid ? plaidClass(plaid) : "bg-fill"} flex flex-none items-center justify-center border-goldink border-dashed`}
      style={{ width, borderRightWidth: border, "--s": 0.75 } as CSSProperties}
    >
      {children}
    </span>
  );
}

/** Великий квиток на екрані просьби: «Нагорода / Цьом». */
export function PrizeTicket({ plaid, label, prize }: { plaid: Plaid | null; label: string; prize: string }) {
  return (
    <div className="drop-shadow-[0_8px_16px_color-mix(in_srgb,var(--shade)_14%,transparent)]">
      <div className="flex min-h-[190px] rounded-[24px] bg-gold text-goldink" style={masked(13)}>
        <Stub plaid={plaid} width={84} border={3} />
        <span className="flex min-w-0 flex-1 flex-col justify-center gap-1 py-5 pr-[26px] pl-5">
          <span className="text-[15px] leading-5 font-[550]">{label}</span>
          <span className="text-[48px] leading-[52px] font-extrabold tracking-[-0.02em] break-words">{prize}</span>
        </span>
      </div>
    </div>
  );
}

/** Квиток боргу в «Своїх»: «Кава в ліжко / за полагоджений кран» і «Отримав». */
export function DebtTicket({
  person,
  reward,
  note,
  action,
}: {
  person: { name: string; plaid: Plaid | null };
  reward: string;
  note: string;
  action: { label: string; onClick: () => void; disabled?: boolean };
}) {
  return (
    <li className="drop-shadow-[0_2px_5px_color-mix(in_srgb,var(--shade)_10%,transparent)]">
      <div className="flex min-h-[76px] items-stretch rounded-2xl bg-gold text-goldink" style={masked(8)}>
        <Stub plaid={person.plaid} width={66} border={2}>
          <Avatar plaid={person.plaid} name={person.name} size={38} />
        </Stub>
        <span className="flex min-w-0 flex-1 flex-col justify-center px-3.5 py-2">
          <span className="text-[19px] leading-6 font-bold break-words">{reward}</span>
          <span className="text-[14px] leading-[18px]">{note}</span>
        </span>
        <button
          type="button"
          onClick={action.onClick}
          disabled={action.disabled}
          className="mr-[18px] min-h-11 cursor-pointer self-center rounded-[22px] border-0 bg-goldink px-4 text-[15px] leading-5 font-semibold text-white disabled:cursor-default disabled:opacity-60"
        >
          {action.label}
        </button>
      </div>
    </li>
  );
}

/** Золотий квиток «Найчастіша нагорода» внизу статистики. */
export function TopPrize({ picture, prize }: { picture: string; prize: string }) {
  return (
    <section className="flex-none drop-shadow-[0_2px_5px_color-mix(in_srgb,var(--shade)_10%,transparent)]">
      <div className="flex min-h-[76px] items-center gap-3.5 rounded-[18px] bg-gold px-[26px] text-goldink" style={masked(8)}>
        {/* eslint-disable-next-line @next/next/no-img-element -- статична картинка з public/pictures */}
        <img src={picture} alt="" className="size-11 flex-none object-contain" />
        <span className="min-w-0 flex-1 py-2">
          <span className="block text-[14px] leading-[18px]">Найчастіша нагорода</span>
          <span className="block text-[20px] leading-[26px] font-[750] break-words">{prize}</span>
        </span>
      </div>
    </section>
  );
}
