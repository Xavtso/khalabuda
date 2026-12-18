import { useId } from "react";
import type { Plaid } from "./avatar";

const W = 402; // ширина макета: SVG розтягується на всю ширину екрана
const H = 132;

const vars = (plaid: Plaid) => {
  const key = plaid.toLowerCase();
  return { p: `var(--plaid-${key})`, b: `var(--plaid-${key}-band)`, t: `var(--plaid-${key}-thread)` };
};

/** Клітинка людини як SVG-візерунок: для клаптиків канопи. */
function PlaidPattern({ id, plaid, scale }: { id: string; plaid: Plaid; scale: number }) {
  const c = vars(plaid);
  return (
    <pattern id={id} width="40" height="40" patternUnits="userSpaceOnUse" patternTransform={`scale(${scale})`}>
      <rect width="40" height="40" style={{ fill: c.p }} />
      <g style={{ fill: c.b }} fillOpacity="0.55">
        <rect width="14" height="40" />
        <rect width="40" height="14" />
      </g>
      <g style={{ fill: c.t }} fillOpacity="0.7">
        <rect x="26" width="2.6" height="40" />
        <rect y="26" width="40" height="2.6" />
      </g>
      <g style={{ fill: c.b }} fillOpacity="0.5">
        <rect x="33" width="1.6" height="40" />
        <rect y="33" width="40" height="1.6" />
      </g>
    </pattern>
  );
}

const SHARE_W = 370;

/**
 * Канопа «Хто скільки зробив»: ширина клаптика — частка людини. Хто вийшов, сірий.
 * Ніхто нічого не зробив — клаптики однакові, щоб картка не була порожньою.
 */
export function ShareCanopy({ people, label }: { people: { plaid: Plaid | null; total: number }[]; label: string }) {
  const id = useId().replaceAll(":", "");
  const sum = people.reduce((a, p) => a + p.total, 0);
  const f = (n: number) => n.toFixed(1);
  const panels: { plaid: Plaid | null; shape: string; seam: string }[] = [];
  let x0 = 0;
  for (const person of people) {
    const width = sum ? (SHARE_W * person.total) / sum : SHARE_W / people.length;
    if (!width) continue;
    const x1 = x0 + width;
    const mid = (x0 + x1) / 2;
    panels.push({ plaid: person.plaid, shape: `M${f(x0)} 0H${f(x1)}V92Q${f(mid)} 124 ${f(x0)} 92Z`, seam: `M${f(x0)} 84Q${f(mid)} 116 ${f(x1)} 84` });
    x0 = x1;
  }
  return (
    <svg role="img" aria-label={label} width={SHARE_W} height="124" viewBox={`0 0 ${SHARE_W} 124`} className="block h-auto w-full">
      <defs>
        {panels.map(({ plaid }, i) => plaid && <PlaidPattern key={i} id={`${id}p${i}`} plaid={plaid} scale={0.8} />)}
      </defs>
      {panels.map(({ plaid, shape }, i) => (
        <path key={i} d={shape} style={{ fill: plaid ? `url(#${id}p${i})` : "var(--fill)" }} />
      ))}
      <path d={panels.map((p) => p.seam).join("")} fill="none" style={{ stroke: "var(--white)" }} strokeOpacity="0.8" strokeWidth="1.6" strokeDasharray="7 6" />
    </svg>
  );
}

/**
 * Канопа над «Домом»: клаптик клітинки кожного мешканця, зшиті разом, і тепле світло під ними.
 * Сила світла задана токенами --lampa і --lampb, у темній темі вона тихіша.
 */
export function Canopy({ plaids }: { plaids: Plaid[] }) {
  const id = useId().replaceAll(":", "");
  const width = W / Math.max(plaids.length, 1);
  const panels = plaids.map((plaid, i) => {
    const x0 = i * width;
    const x1 = x0 + width;
    const mid = x0 + width / 2;
    return { plaid, x0, x1, mid, shape: `M${x0} 0H${x1}V108Q${mid} 142 ${x0} 108Z` };
  });

  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 h-[270px]"
        style={{
          top: "calc(96px + var(--inset-top))",
          background:
            "radial-gradient(ellipse 72% 62% at 50% 8%, rgb(255 196 56 / var(--lampa)), rgb(255 184 74 / var(--lampb)) 48%, transparent 100%)",
        }}
      />
      <svg
        aria-hidden="true"
        width={W}
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="pointer-events-none absolute left-0 z-[2] block w-full"
        style={{ top: "var(--inset-top)", filter: "drop-shadow(0 5px 7px color-mix(in srgb, var(--shade) 22%, transparent))" }}
      >
        <defs>
          {panels.map(({ plaid }, i) => (
            <PlaidPattern key={i} id={`${id}p${i}`} plaid={plaid} scale={0.78} />
          ))}
          <linearGradient id={`${id}fold`} x1="0" x2="1">
            <stop offset="0" stopColor="black" stopOpacity="0.26" />
            <stop offset="0.22" stopColor="white" stopOpacity="0.1" />
            <stop offset="0.5" stopColor="black" stopOpacity="0.06" />
            <stop offset="0.78" stopColor="white" stopOpacity="0.1" />
            <stop offset="1" stopColor="black" stopOpacity="0.26" />
          </linearGradient>
        </defs>
        {panels.map(({ shape }, i) => (
          <path key={`f${i}`} d={shape} fill={`url(#${id}p${i})`} />
        ))}
        {panels.map(({ plaid, shape, x0, x1, mid }, i) => (
          <g key={`s${i}`}>
            <path d={shape} fill={`url(#${id}fold)`} />
            <path
              d={`M${x0} 99Q${mid} 133 ${x1} 99`}
              fill="none"
              style={{ stroke: vars(plaid).t }}
              strokeOpacity="0.85"
              strokeWidth="1.6"
              strokeDasharray="7 6"
            />
          </g>
        ))}
        {panels.slice(1).map(({ x0 }, i) => (
          <g key={`seam${i}`}>
            <path d={`M${x0} 0V108`} stroke="black" strokeOpacity="0.22" strokeWidth="3" />
            <path d={`M${x0 - 4} 0V108M${x0 + 4} 0V108`} stroke="white" strokeOpacity="0.6" strokeWidth="1.3" strokeDasharray="6 6" />
          </g>
        ))}
      </svg>
    </>
  );
}
