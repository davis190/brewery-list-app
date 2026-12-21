// Progress as a pint filling up: lager to the line, a foam head, a few slow bubbles.
import { useEffect, useState } from "react";

export default function PintGlass({ value, total, size = 112 }: { value: number; total: number; size?: number }) {
  const p = total ? Math.min(1, value / total) : 0;
  const [fill, setFill] = useState(0);
  useEffect(() => { const t = requestAnimationFrame(() => setFill(p)); return () => cancelAnimationFrame(t); }, [p]);
  // glass interior: top y=14 (wide) → bottom y=128 (narrow)
  const top = 14, bottom = 128, level = bottom - (bottom - top) * fill;
  return (
    <div className="pint" style={{ width: size }} role="img" aria-label={`${value} of ${total}`}>
      <svg viewBox="0 0 112 140">
        <defs>
          <clipPath id="pint-inside"><path d="M14 12 H98 L88 130 Q87 134 83 134 H29 Q25 134 24 130 Z" /></clipPath>
          <linearGradient id="lager" x1="0" x2="1">
            <stop offset="0" stopColor="var(--beer-1)" /><stop offset=".55" stopColor="var(--beer-2)" /><stop offset="1" stopColor="var(--beer-1)" />
          </linearGradient>
        </defs>
        <g clipPath="url(#pint-inside)">
          <rect x="0" y="0" width="112" height="140" className="pint-empty" />
          <rect x="0" y={level} width="112" height={140 - level} fill="url(#lager)" className="pint-beer" />
          {fill > 0.04 && <rect x="0" y={level - 9} width="112" height="11" rx="5" className="pint-foam" style={{ transform: `translateY(0)` }} />}
          {fill > 0.12 && [22, 48, 70, 86].map((x, i) => (
            <circle key={x} cx={x} cy={bottom - 6} r={1.6 + (i % 2)} className="pint-bubble" style={{ animationDelay: `${i * 0.9}s`, ["--rise" as string]: `${-(bottom - level - 14)}px` }} />
          ))}
        </g>
        <path d="M14 12 H98 L88 130 Q87 134 83 134 H29 Q25 134 24 130 Z" className="pint-glass" />
        <path d="M22 22 L30 120" className="pint-shine" />
      </svg>
      <div className="pint-label"><strong>{value}</strong><span>of {total}</span></div>
    </div>
  );
}
