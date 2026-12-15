import type { CSSProperties } from "react";

export type Plaid = "RED" | "BLUE" | "GREEN" | "AMBER" | "TEAL" | "PLUM";

export const PLAIDS: Plaid[] = ["RED", "BLUE", "GREEN", "AMBER", "TEAL", "PLUM"];

export const plaidClass = (plaid: Plaid) => `plaid plaid-${plaid.toLowerCase()}`;

// Біла літера на медовій не читається (контраст 2,5), тому там темна.
const letterColor = (plaid: Plaid) => (plaid === "AMBER" ? "var(--goldink)" : "var(--white)");

/** Аватарка: кружечок у клітинку людини з першою літерою імені. Розмір як у макетах: 32, 34, 36, 56. */
export function Avatar({ plaid, name, size = 36 }: { plaid: Plaid; name: string; size?: number }) {
  const style = {
    width: size,
    height: size,
    padding: Math.round(size * 0.11),
    "--s": size / 72,
  } as CSSProperties;
  return (
    <span role="img" aria-label={name} className={`${plaidClass(plaid)} box-border flex flex-none rounded-full`} style={style}>
      <span
        aria-hidden="true"
        className="flex flex-1 items-center justify-center rounded-full leading-none font-bold"
        style={{ background: "var(--p)", color: letterColor(plaid), fontSize: Math.round(size * 0.42) }}
      >
        {name.trim().charAt(0).toUpperCase()}
      </span>
    </span>
  );
}

/** Кілька аватарок внахлест, з обвідкою кольору картки. */
export function AvatarStack({ people, size = 36 }: { people: { plaid: Plaid; name: string }[]; size?: number }) {
  return (
    <span className="flex">
      {people.map((person, i) => (
        <span key={i} className="flex rounded-full shadow-[0_0_0_2.5px_var(--surface)]" style={{ marginLeft: i === 0 ? 0 : -8 }}>
          <Avatar plaid={person.plaid} name={person.name} size={size} />
        </span>
      ))}
    </span>
  );
}

/** Клітинка-зразок: квадрат для вибору клітинки в «Налаштуваннях» і на запрошенні. */
export function PlaidSwatch({ plaid, size = 44, selected, label, onClick }: {
  plaid: Plaid;
  size?: number;
  selected?: boolean;
  label: string;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={selected}
      onClick={onClick}
      className={`${plaidClass(plaid)} box-border cursor-pointer rounded-[15px] border-[3px] border-surface p-0`}
      style={{
        width: size,
        height: size,
        "--s": 0.75,
        boxShadow: `0 0 0 2.5px ${selected ? "var(--ink)" : "transparent"}`,
      } as CSSProperties}
    />
  );
}

/** Вузька смужка в клітинку: позначка події людини в рядку. */
export function PlaidStripe({ plaid }: { plaid: Plaid }) {
  return (
    <span aria-hidden="true" className="flex w-[26px] justify-center">
      <span className={`${plaidClass(plaid)} h-[30px] w-1.5 rounded-[3px]`} style={{ "--s": 0.4 } as CSSProperties} />
    </span>
  );
}
