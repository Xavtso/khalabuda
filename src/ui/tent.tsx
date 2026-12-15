import { useId } from "react";
import type { Plaid } from "./avatar";

const W = 402;

const vars = (plaid: Plaid) => {
  const key = plaid.toLowerCase();
  return { p: `var(--plaid-${key})`, b: `var(--plaid-${key}-band)`, t: `var(--plaid-${key}-thread)` };
};

export interface TentPanel {
  plaid: Plaid;
  label: string;
}

/**
 * Висока канопа запрошення й першого запуску: клаптики до низу екрана, на кожному бирка з іменем,
 * і світло під ними. Широкий екран обрізає її з боків, а не розтягує клітинку.
 */
export function Tent({ panels, label }: { panels: TentPanel[]; label: string }) {
  const id = useId().replaceAll(":", "");
  const width = W / Math.max(panels.length, 1);
  const tagWidth = Math.min(88, width - 10);
  const shapes = panels.map((panel, i) => {
    const x0 = i * width;
    const x1 = x0 + width;
    const mid = x0 + width / 2;
    const fontSize = Math.min(17, (tagWidth - 10) / Math.max(panel.label.length * 0.56, 1));
    return { ...panel, x0, x1, mid, fontSize, shape: `M${x0} -60H${x1}V262Q${mid} 312 ${x0} 262Z` };
  });

  return (
    <svg
      role="img"
      aria-label={label}
      width="100%"
      height="440"
      viewBox="0 -20 402 420"
      preserveAspectRatio="xMidYMax slice"
      className="block flex-none"
    >
      <defs>
        {shapes.map(({ plaid }, i) => {
          const c = vars(plaid);
          return (
            <pattern key={i} id={`${id}p${i}`} width="40" height="40" patternUnits="userSpaceOnUse">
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
        })}
        <linearGradient id={`${id}fold`} x1="0" x2="1">
          <stop offset="0" stopColor="black" stopOpacity="0.3" />
          <stop offset="0.25" stopColor="white" stopOpacity="0.08" />
          <stop offset="0.5" stopColor="black" stopOpacity="0.08" />
          <stop offset="0.78" stopColor="white" stopOpacity="0.08" />
          <stop offset="1" stopColor="black" stopOpacity="0.3" />
        </linearGradient>
        <radialGradient id={`${id}lamp`} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" style={{ stopColor: "var(--lamp1)" }} stopOpacity="0.95" />
          <stop offset="0.35" style={{ stopColor: "var(--lamp2)" }} stopOpacity="0.45" />
          <stop offset="1" style={{ stopColor: "var(--lamp2)" }} stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="201" cy="285" rx="260" ry="130" fill={`url(#${id}lamp)`} />
      {shapes.map(({ plaid, shape, x0, x1, mid }, i) => (
        <g key={`p${i}`}>
          <path d={shape} fill={`url(#${id}p${i})`} />
          <path d={shape} fill={`url(#${id}fold)`} />
          <path
            d={`M${x0} 250Q${mid} 300 ${x1} 250`}
            fill="none"
            style={{ stroke: vars(plaid).t }}
            strokeOpacity="0.85"
            strokeWidth="2"
            strokeDasharray="8 7"
          />
        </g>
      ))}
      {shapes.slice(1).map(({ x0 }, i) => (
        <g key={`s${i}`}>
          <path d={`M${x0} -60V262`} stroke="black" strokeOpacity="0.25" strokeWidth="3" />
          <path d={`M${x0 - 5} -60V262M${x0 + 5} -60V262`} stroke="white" strokeOpacity="0.6" strokeWidth="1.5" strokeDasharray="7 7" />
        </g>
      ))}
      {shapes.map(({ label: name, mid, fontSize }, i) => (
        <g key={`t${i}`}>
          <rect x={mid - tagWidth / 2} y="150" width={tagWidth} height="34" rx="9" style={{ fill: "var(--white)" }} />
          <text
            x={mid}
            y="173"
            textAnchor="middle"
            fontFamily="Fixel, sans-serif"
            fontSize={fontSize}
            fontWeight="650"
            style={{ fill: "var(--shade)" }}
          >
            {name}
          </text>
          <circle cx={mid} cy="150" r="5" style={{ fill: "var(--shade)" }} />
        </g>
      ))}
    </svg>
  );
}
