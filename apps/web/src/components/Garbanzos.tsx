import { useId } from "react";

type GarbanzosProps = {
  size?: "lg" | "sm";
};

const COINS = [
  { cx: 76, cy: 74, r: 23, rot: -14, mus: 11.2 },
  { cx: 124, cy: 74, r: 23, rot: 12, mus: 11.2 },
  { cx: 100, cy: 64, r: 24, rot: 0, mus: 11.6 },
  { cx: 66, cy: 102, r: 23, rot: -8, mus: 11.2 },
  { cx: 134, cy: 102, r: 23, rot: 9, mus: 11.2 },
  { cx: 80, cy: 128, r: 22.5, rot: -6, mus: 11 },
  { cx: 120, cy: 128, r: 22.5, rot: 7, mus: 11 },
  { cx: 100, cy: 136, r: 23, rot: 0, mus: 11.2 },
  { cx: 100, cy: 100, r: 27.5, rot: 0, mus: 13.4 },
] as const;

export function Garbanzos({ size = "lg" }: GarbanzosProps) {
  const uid = useId().replace(/:/g, "");
  const face = `${uid}-face`;
  const rim = `${uid}-rim`;
  const pot = `${uid}-pot`;
  const well = `${uid}-well`;
  const shine = `${uid}-shine`;
  const shadow = `${uid}-shadow`;
  const clip = `${uid}-clip`;

  return (
    <div className={`garbanzos garbanzos-${size}`} aria-hidden="true">
      <svg viewBox="0 0 200 200">
        <defs>
          <radialGradient id={face} cx="32%" cy="26%" r="74%">
            <stop offset="0%" stopColor="#FFF4CC" />
            <stop offset="34%" stopColor="#E4BE6A" />
            <stop offset="72%" stopColor="#B98D38" />
            <stop offset="100%" stopColor="#7E5B1B" />
          </radialGradient>
          <linearGradient id={rim} x1="16%" y1="6%" x2="88%" y2="94%">
            <stop offset="0%" stopColor="#FFF4CC" />
            <stop offset="26%" stopColor="#E4BE6A" />
            <stop offset="64%" stopColor="#B98D38" />
            <stop offset="100%" stopColor="#7E5B1B" />
          </linearGradient>
          <linearGradient id={pot} x1="18%" y1="0%" x2="84%" y2="100%">
            <stop offset="0%" stopColor="#FFF4CC" />
            <stop offset="20%" stopColor="#E4BE6A" />
            <stop offset="56%" stopColor="#B98D38" />
            <stop offset="100%" stopColor="#7E5B1B" />
          </linearGradient>
          <radialGradient id={well} cx="50%" cy="40%" r="70%">
            <stop offset="0%" stopColor="#18463e" />
            <stop offset="100%" stopColor="#061612" />
          </radialGradient>
          <linearGradient id={shine} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FFF4CC" stopOpacity="0.78" />
            <stop offset="42%" stopColor="#FFF4CC" stopOpacity="0" />
          </linearGradient>
          <filter id={shadow} x="-25%" y="-20%" width="150%" height="160%">
            <feDropShadow dx="0" dy="2.2" stdDeviation="1.8" floodColor="#000000" floodOpacity="0.42" />
          </filter>
          <clipPath id={clip}>
            <circle cx="100" cy="100" r="62" />
          </clipPath>
        </defs>

        <circle
          cx="100"
          cy="100"
          r="93"
          fill="none"
          stroke="rgba(214, 180, 106, 0.34)"
          strokeWidth="1.35"
          strokeDasharray="3.1 4.3"
        />

        <ellipse cx="101" cy="178" rx="56" ry="8.5" fill="rgba(0, 0, 0, 0.3)" />

        <g filter={`url(#${shadow})`}>
          <circle cx="100" cy="100" r="77" fill={`url(#${pot})`} />
          <circle cx="100" cy="100" r="77" fill={`url(#${shine})`} />
          <circle cx="100" cy="100" r="68.2" fill="#7E5B1B" />
          <circle cx="100" cy="100" r="64.2" fill={`url(#${well})`} />
          <circle
            cx="100"
            cy="100"
            r="72.4"
            fill="none"
            stroke="#FFF4CC"
            strokeWidth="1.45"
            opacity="0.48"
          />
          <circle
            cx="100"
            cy="100"
            r="65.4"
            fill="none"
            stroke="#E4BE6A"
            strokeWidth="1.1"
            opacity="0.55"
          />
        </g>

        <g clipPath={`url(#${clip})`}>
          {COINS.map((coin, index) => (
            <g
              key={index}
              transform={`translate(${coin.cx} ${coin.cy}) rotate(${coin.rot})`}
              filter={`url(#${shadow})`}
            >
              <circle r={coin.r} fill={`url(#${rim})`} />
              <circle r={coin.r - 2.6} fill={`url(#${face})`} />
              <circle
                r={coin.r - 5.4}
                fill="none"
                stroke="#7E5B1B"
                strokeWidth="1.05"
                opacity="0.5"
              />
              <circle
                r={coin.r - 6.7}
                fill="none"
                stroke="#FFF4CC"
                strokeWidth="0.7"
                opacity="0.38"
              />
              <text
                className="amarraco-label amarraco-label-shine"
                y={coin.mus * 0.34}
                textAnchor="middle"
                fontSize={coin.mus}
              >
                MUS
              </text>
              <text
                className="amarraco-label"
                y={coin.mus * 0.32}
                textAnchor="middle"
                fontSize={coin.mus}
              >
                MUS
              </text>
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
}
