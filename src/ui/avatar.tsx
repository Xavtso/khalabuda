import type { CSSProperties } from "react";

export type Plaid = "RED" | "BLUE" | "GREEN" | "AMBER" | "TEAL" | "PLUM";

export const PLAIDS: Plaid[] = ["RED", "BLUE", "GREEN", "AMBER", "TEAL", "PLUM"];

export const plaidClass = (plaid: Plaid) => `plaid plaid-${plaid.toLowerCase()}`;

// Біла літера на медовій не читається (контраст 2,5), тому там темна.
const letterColor = (plaid: Plaid) => (plaid === "AMBER" ? "var(--goldink)" : "var(--white)");

/**
 * Аватарка: кружечок у клітинку людини з першою літерою імені. Розмір як у макетах: 32, 34, 36, 56.
 * plaid null — людина вийшла й клітинку звільнила: сірий кружечок, щоб в історії її було видно.
 */
export function Avatar({ plaid, name, size = 36 }: { plaid: Plaid | null; name: string; size?: number }) {
  const style = {
    width: size,
    height: size,
    padding: Math.round(size * 0.11),
    "--s": size / 72,
  } as CSSProperties;
  return (
    <span role="img" aria-label={name} className={`${plaid ? plaidClass(plaid) : "bg-fill"} box-border flex flex-none rounded-full`} style={style}>
      <span
        aria-hidden="true"
        className="flex flex-1 items-center justify-center rounded-full leading-none font-bold"
        style={{ background: plaid ? "var(--p)" : "var(--fill)", color: plaid ? letterColor(plaid) : "var(--muted)", fontSize: Math.round(size * 0.42) }}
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

/**
 * Клітинка-зразок для вибору. tone="card" — у картці «Налаштувань» (44, обвідка кольору картки),
 * "night" — на темному тлі запрошення (60, біле кільце навколо вибраної).
 */
export function PlaidSwatch({ plaid, size, selected, label, onClick, tone = "card" }: {
  plaid: Plaid;
  size?: number | string;
  selected?: boolean;
  label: string;
  onClick?: () => void;
  tone?: "card" | "night";
}) {
  const night = tone === "night";
  const side = size ?? (night ? 60 : 44);
  const ring = selected ? (night ? "var(--white)" : "var(--ink)") : "transparent";
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={!!selected}
      onClick={onClick}
      className={`${plaidClass(plaid)} box-border flex-none cursor-pointer border-[3px] p-0 ${night ? "rounded-[20px] border-night" : "rounded-[15px] border-surface"}`}
      style={{
        width: side,
        height: side,
        "--s": 0.75,
        boxShadow: `0 0 0 ${night ? 3 : 2.5}px ${ring}`,
      } as CSSProperties}
    />
  );
}

export const PLAID_NAMES: Record<Plaid, string> = {
  RED: "червона",
  BLUE: "синя",
  GREEN: "зелена",
  AMBER: "медова",
  TEAL: "бірюзова",
  PLUM: "сливова",
};

/** Вузька смужка в клітинку: позначка події в рядку. Кілька людей — смужка ділиться на шматки згори вниз. */
export function PlaidStripe({ plaids }: { plaids: (Plaid | null)[] }) {
  return (
    <span aria-hidden="true" className="flex w-[26px] flex-none justify-center">
      <span className="flex h-[30px] w-1.5 flex-col overflow-hidden rounded-[3px] bg-fill">
        {plaids.map((plaid, i) => (
          <span key={i} className={`flex-1 ${plaid ? plaidClass(plaid) : "bg-fill"}`} style={{ "--s": 0.4 } as CSSProperties} />
        ))}
      </span>
    </span>
  );
}
