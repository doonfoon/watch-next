// Hand-built SVG artwork for Wolfpack Picks. No external images, so nothing to license.

import type { SVGProps } from "react";

/** Geometric, faceted wolf head used for the logo and favicon. */
export function WolfHead(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" {...props}>
      {/* ears */}
      <polygon points="11,3 25,19 14,27" fill="#8e9dc0" />
      <polygon points="53,3 39,19 50,27" fill="#6f7fa6" />
      <polygon points="14,9 22,19 16,24" fill="#2a3a5e" />
      <polygon points="50,9 42,19 48,24" fill="#22304d" />
      {/* head */}
      <polygon points="14,27 25,19 32,22 32,40 20,46 9,38" fill="#b6c3e0" />
      <polygon points="50,27 39,19 32,22 32,40 44,46 55,38" fill="#93a3c8" />
      <polygon points="25,19 32,22 39,19 32,33" fill="#dfe6f5" />
      <polygon points="9,38 20,46 16,47" fill="#7787ad" />
      <polygon points="55,38 44,46 48,47" fill="#5e6e96" />
      {/* muzzle */}
      <polygon points="20,46 32,40 32,61 27,58" fill="#e9eef8" />
      <polygon points="44,46 32,40 32,61 37,58" fill="#c7d2ea" />
      {/* nose */}
      <polygon points="28.5,51 35.5,51 32,56" fill="#0a1020" />
      {/* eyes */}
      <polygon points="20.5,33 28,34.5 22.5,37" fill="#ffbd4a" />
      <polygon points="43.5,33 36,34.5 41.5,37" fill="#ffbd4a" />
    </svg>
  );
}

/** Sitting wolf, howling up and to the right. Fill with currentColor. */
export function HowlingWolf(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 190 214" aria-hidden="true" fill="currentColor" {...props}>
      {/* body, neck ruff, head and ears */}
      <path d="M50 212 C30 207 26 178 38 152 C48 128 66 112 86 101 L90 93 L97 90 L100 80 L107 76 L108 65 L115 58 L114 44 L116 8 L133 29 C141 24 151 21 160 18 L181 5 L184 9 L180 16 L166 27 L178 29 C170 38 160 45 152 51 C148 63 149 80 151 96 C155 111 153 127 147 137 L147 196 C149 202 157 204 157 209 L157 212 L128 212 L130 201 L130 152 C124 152 119 158 115 168 C113 182 115 197 121 205 L124 212 Z" />
      {/* bushy tail */}
      <path d="M44 188 C30 192 15 186 3 197 C2 206 20 213 56 213 Z" />
    </svg>
  );
}

export function PawPrint(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor" {...props}>
      <ellipse cx="12" cy="16" rx="5" ry="4.2" />
      <ellipse cx="5.5" cy="10" rx="2" ry="2.6" transform="rotate(-20 5.5 10)" />
      <ellipse cx="9.5" cy="6" rx="2" ry="2.7" transform="rotate(-6 9.5 6)" />
      <ellipse cx="14.5" cy="6" rx="2" ry="2.7" transform="rotate(6 14.5 6)" />
      <ellipse cx="18.5" cy="10" rx="2" ry="2.6" transform="rotate(20 18.5 10)" />
    </svg>
  );
}

// Deterministic star field so server and client render the same thing.
const STARS = (() => {
  let seed = 7;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  return Array.from({ length: 70 }, () => ({
    x: rand() * 1200,
    y: rand() * 260,
    r: rand() * 1.3 + 0.4,
    delay: rand() * 4,
  }));
})();

/** Moonlit ridge with a howling wolf. Sits behind the hero text. */
export function NightScene({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 1200 420"
      preserveAspectRatio="xMaxYMax slice"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <radialGradient id="moon-glow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ffe3ae" stopOpacity="0.35" />
          <stop offset="0.45" stopColor="#ffd27f" stopOpacity="0.08" />
          <stop offset="1" stopColor="#ffd27f" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="moon-face" cx="0.38" cy="0.35" r="0.75">
          <stop offset="0" stopColor="#fff6e2" />
          <stop offset="0.7" stopColor="#ffe3ae" />
          <stop offset="1" stopColor="#f3c97c" />
        </radialGradient>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#060a14" />
          <stop offset="1" stopColor="#111c36" />
        </linearGradient>
      </defs>

      <rect width="1200" height="420" fill="url(#sky)" />

      {STARS.map((s, i) => (
        <circle
          key={i}
          cx={s.x}
          cy={s.y}
          r={s.r}
          fill="#e6eaf4"
          className="animate-twinkle"
          style={{ animationDelay: `${s.delay}s` }}
        />
      ))}

      {/* moon */}
      <circle cx="960" cy="150" r="230" fill="url(#moon-glow)" />
      <circle cx="960" cy="150" r="92" fill="url(#moon-face)" />
      <circle cx="930" cy="128" r="14" fill="#f0c779" opacity="0.35" />
      <circle cx="985" cy="178" r="20" fill="#f0c779" opacity="0.3" />
      <circle cx="992" cy="118" r="8" fill="#f0c779" opacity="0.3" />

      {/* far mountains */}
      <path
        d="M0 330 L90 270 L170 305 L260 235 L360 300 L450 250 L540 310 L640 240 L730 300 L820 255 L900 290 L1010 225 L1110 285 L1200 250 L1200 420 L0 420 Z"
        fill="#16223d"
      />
      {/* near hills with pines */}
      <path
        d="M0 370 C120 345 220 360 330 350 C460 338 560 365 700 352 C800 343 840 330 900 320 L1200 330 L1200 420 L0 420 Z"
        fill="#0d1528"
      />
      {[60, 92, 120, 250, 278, 470, 500, 640, 668, 700].map((x, i) => {
        const h = 34 + ((i * 13) % 22);
        const base = 362 - (i % 3) * 4;
        return (
          <polygon key={x} points={`${x},${base - h} ${x - h / 3.2},${base} ${x + h / 3.2},${base}`} fill="#0d1528" />
        );
      })}

      {/* rock ledge + wolf, silhouetted against the moon */}
      <path d="M860 420 L872 318 L900 300 L990 296 L1030 316 L1060 420 Z" fill="#070b16" />
      <g transform="translate(872 104)">
        <HowlingWolf width="180" height="203" x="0" y="0" style={{ color: "#070b16" }} />
      </g>
    </svg>
  );
}
