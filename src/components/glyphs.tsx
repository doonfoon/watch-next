import type { SVGProps } from "react";

/**
 * Wolfpack's own line icons: 24px grid, 1.6 stroke, round joins. They replace emoji around the site.
 * Keep new ones in the same style: one weight, few strokes, at most one small filled accent.
 */
type P = SVGProps<SVGSVGElement>;
const base = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};
const dot = { fill: "currentColor", stroke: "none" } as const;

/* ---------- Genres ---------- */

export const ActionGlyph = (p: P) => (
  <svg {...base} {...p}>
    <path d="M13 2.6l.6 4.5 4-2.8-.2 4.6 3.6.2-3.8 2.9 3.5 3.9-3.7-.3.6 4.1-4.5-2.6-1.1 4.4-1.9-3.6-4.5 1.2 2.2-4-4.8-.2 2.8-3.5L3 9.1l4.8-.2-.6-5.1 2.9 2.3z" />
  </svg>
);
export const AdventureGlyph = (p: P) => (
  <svg {...base} {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M15.5 8.5 13.2 13.2 8.5 15.5l2.3-4.7z" />
    <path d="M15.5 8.5 13.2 13.2l-2.4-2.4z" {...dot} />
  </svg>
);
export const AnimationGlyph = (p: P) => (
  <svg {...base} {...p}>
    <path d="M3 20.5h18" />
    <circle cx="5.5" cy="17.2" r="1.6" strokeOpacity=".4" />
    <circle cx="10.2" cy="11.2" r="2.1" strokeOpacity=".7" />
    <circle cx="16.8" cy="7.2" r="3" />
    <path d="M5.5 14c.8-2.8 2-4.6 3.4-5.6M11.7 7.2c1.1-1.2 2.2-1.9 3.3-2.2" strokeOpacity=".4" strokeDasharray="0.1 2.2" />
  </svg>
);
export const ComedyGlyph = (p: P) => (
  <svg {...base} {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M7.8 10c.7-.9 1.9-.9 2.6 0M13.6 10c.7-.9 1.9-.9 2.6 0" />
    <path d="M7.5 13.5h9a4.5 4.5 0 0 1-9 0z" />
  </svg>
);
export const CrimeGlyph = (p: P) => (
  <svg {...base} {...p}>
    <path d="M5.2 13v-2a6.8 6.8 0 0 1 11.6-4.8" />
    <path d="M18.6 9.2c.2.6.2 1.2.2 1.8v1.5" />
    <path d="M9 11a3 3 0 0 1 6 0v1.5c0 3-.6 5.4-1.8 7.5" />
    <path d="M12 11.5V13c0 2.6-.6 4.8-1.8 6.6" />
    <path d="M9 14.5c-.2 1.8-.8 3.4-1.8 4.8" />
    <path d="M18.6 15.5c-.2 1.5-.6 2.9-1.1 4.1" />
    <path d="M5.4 16.5c-.2.8-.5 1.5-.9 2.2" />
  </svg>
);
export const DocumentaryGlyph = (p: P) => (
  <svg {...base} {...p}>
    <rect x="3" y="7" width="12" height="10" rx="2" />
    <path d="m15 10.5 5.5-3v9L15 13.5" />
    <circle cx="6.8" cy="10.3" r="1" {...dot} />
  </svg>
);
export const DramaGlyph = (p: P) => (
  <svg {...base} {...p}>
    <path d="M5 4.5c4.6 1.5 9.4 1.5 14 0V11a7 7 0 0 1-14 0z" />
    <path d="M8.3 10.2c.7.5 1.6.5 2.3 0M13.4 10.2c.7.5 1.6.5 2.3 0" />
    <path d="M9.5 15.6c1.5-1.2 3.5-1.2 5 0" />
  </svg>
);
export const FamilyGlyph = (p: P) => (
  <svg {...base} {...p}>
    <path d="M3.5 11 12 4l8.5 7" />
    <path d="M6 9.2v10.3h12V9.2" />
    <path d="M10 19.5V15a2 2 0 0 1 4 0v4.5" />
  </svg>
);
export const FantasyGlyph = (p: P) => (
  <svg {...base} {...p}>
    <path d="M4 20 14.5 9.5" />
    <path d="M17 3.2l1 2.8 2.8 1-2.8 1-1 2.8-1-2.8-2.8-1 2.8-1z" />
    <path d="M8 4.5v3M6.5 6h3M19.5 14v2.5M18.2 15.2h2.6" />
  </svg>
);
export const HistoryGlyph = (p: P) => (
  <svg {...base} {...p}>
    <path d="M3.5 7 12 3l8.5 4z" />
    <path d="M5 9.5h14M6.5 9.5v8M10.2 9.5v8M13.8 9.5v8M17.5 9.5v8M4.5 17.5h15M3 20.5h18" />
  </svg>
);
export const HorrorGlyph = (p: P) => (
  <svg {...base} {...p}>
    <path d="M6 20.5V11a6 6 0 0 1 12 0v9.5l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5z" />
    <circle cx="10" cy="11" r="1.1" {...dot} />
    <circle cx="14" cy="11" r="1.1" {...dot} />
  </svg>
);
export const MusicGlyph = (p: P) => (
  <svg {...base} {...p}>
    <path d="M9 18V6l10-2v12M9 9.5l10-2" />
    <circle cx="6.5" cy="18" r="2.5" />
    <circle cx="16.5" cy="16" r="2.5" />
  </svg>
);
export const MysteryGlyph = (p: P) => (
  <svg {...base} {...p}>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="10" r="2.3" />
    <path d="M11 12.1 10.2 16.5h3.6L13 12.1" />
  </svg>
);
export const RomanceGlyph = (p: P) => (
  <svg {...base} {...p}>
    <path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z" />
  </svg>
);
export const SciFiGlyph = (p: P) => (
  <svg {...base} {...p}>
    <circle cx="12" cy="12" r="5.5" />
    <path d="M7.2 9.4C4 9.6 2 10.5 2.3 11.8c.4 2 5.6 2.7 11.6 1.5s10.3-3.6 9.9-5.6c-.2-1.2-2.3-1.7-5.3-1.4" transform="rotate(8 12 12)" />
  </svg>
);
export const ThrillerGlyph = (p: P) => (
  <svg {...base} {...p}>
    <path d="M2.5 12.5h4l2-5 3.5 10 2.5-7 1.5 2h5.5" />
  </svg>
);
export const WarGlyph = (p: P) => (
  <svg {...base} {...p}>
    <path d="M8 2.5 12 9l4-6.5M8 2.5h2.5M13.5 2.5H16" />
    <circle cx="12" cy="15" r="6" />
    <path d="m12 11.8.9 1.9 2.1.3-1.5 1.5.4 2.1-1.9-1-1.9 1 .4-2.1L9 14l2.1-.3z" />
  </svg>
);
export const WesternGlyph = (p: P) => (
  <svg {...base} {...p}>
    <path d="M7.5 13V8.6C7.5 7 8.6 5.5 10 5.5c.8 0 1.4.6 2 1.2.6-.6 1.2-1.2 2-1.2 1.4 0 2.5 1.5 2.5 3.1V13" />
    <path d="M7.5 10.8h9" />
    <path d="M2.5 12c1.8 2.8 5 4.2 9.5 4.2s7.7-1.4 9.5-4.2" />
  </svg>
);

/* ---------- Games ---------- */

export const CastGlyph = (p: P) => (
  <svg {...base} {...p}>
    <path d="M8.5 4.5V4A1.5 1.5 0 0 1 10 2.5h8A1.5 1.5 0 0 1 19.5 4v11a1.5 1.5 0 0 1-1.5 1.5h-.5" />
    <rect x="4.5" y="6.5" width="12" height="15" rx="1.5" />
    <circle cx="10.5" cy="12" r="2.3" />
    <path d="M7 18.5c.7-1.9 2-2.8 3.5-2.8s2.8.9 3.5 2.8" />
  </svg>
);
export const DartGlyph = (p: P) => (
  <svg {...base} {...p}>
    <circle cx="11" cy="13" r="8.5" />
    <circle cx="11" cy="13" r="4.5" />
    <circle cx="11" cy="13" r="1.2" {...dot} />
    <path d="m11 13 8.5-8.5M17 3.5l.5 3 3 .5" />
  </svg>
);
export const PixelGlyph = (p: P) => (
  <svg {...base} {...p}>
    <rect x="3.5" y="3.5" width="17" height="17" rx="2.5" />
    <path d="M9.2 3.5v17M14.8 3.5v17M3.5 9.2h17M3.5 14.8h17" strokeOpacity=".45" />
    <rect x="9.2" y="3.5" width="5.6" height="5.7" {...dot} opacity=".9" />
    <rect x="3.5" y="9.2" width="5.7" height="5.6" {...dot} opacity=".45" />
    <rect x="14.8" y="14.8" width="5.7" height="5.7" rx="0" {...dot} opacity=".7" />
  </svg>
);
export const DoubleFeatureGlyph = (p: P) => (
  <svg {...base} {...p}>
    <rect x="3" y="8.5" width="7.5" height="12" rx="1.5" />
    <rect x="13.5" y="3.5" width="7.5" height="17" rx="1.5" />
    <path d="M6.75 12.5v4M17.25 8v8" strokeOpacity=".5" />
  </svg>
);

/* ---------- Clues, stats, ranks ---------- */

export const FilmGlyph = (p: P) => (
  <svg {...base} {...p}>
    <rect x="4" y="3" width="16" height="18" rx="2" />
    <path d="M8 3v18M16 3v18M4 7.5h4M4 12h4M4 16.5h4M16 7.5h4M16 12h4M16 16.5h4" />
  </svg>
);
export const CalendarGlyph = (p: P) => (
  <svg {...base} {...p}>
    <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
    <path d="M3.5 10h17M8 3v4M16 3v4" />
  </svg>
);
export const ClapperGlyph = (p: P) => (
  <svg {...base} {...p}>
    <path d="M3.5 10h17v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />
    <path d="m3.5 10-.6-3.2a1 1 0 0 1 .8-1.2l14.2-2.5a1 1 0 0 1 1.2.8l.5 2.6z" />
    <path d="m7.4 5.3 2.3 3.1M12 4.5l2.3 3.1" />
  </svg>
);
export const BulbGlyph = (p: P) => (
  <svg {...base} {...p}>
    <path d="M9.5 17.5h5M10.5 20.5h3" />
    <path d="M12 3a6 6 0 0 0-3.6 10.8c.6.5 1.1 1.3 1.1 2.2v1.5h5V16c0-.9.5-1.7 1.1-2.2A6 6 0 0 0 12 3z" />
  </svg>
);
export const FocusGlyph = (p: P) => (
  <svg {...base} {...p}>
    <path d="M4 8.5v-3A1.5 1.5 0 0 1 5.5 4h3M15.5 4h3A1.5 1.5 0 0 1 20 5.5v3M20 15.5v3a1.5 1.5 0 0 1-1.5 1.5h-3M8.5 20h-3A1.5 1.5 0 0 1 4 18.5v-3" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);
export const TicketGlyph = (p: P) => (
  <svg {...base} {...p}>
    <path d="M3.5 8a1 1 0 0 1 1-1h15a1 1 0 0 1 1 1v2.2a1.8 1.8 0 0 0 0 3.6V16a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1v-2.2a1.8 1.8 0 0 0 0-3.6z" />
    <path d="M14.5 7v10" strokeDasharray="1.5 2" />
  </svg>
);
export const TimerGlyph = (p: P) => (
  <svg {...base} {...p}>
    <circle cx="12" cy="13" r="8" />
    <path d="M12 9v4l2.5 2M10 2.5h4" />
  </svg>
);
export const StarGlyph = (p: P) => (
  <svg {...base} {...p}>
    <path d="m12 3.5 2.5 5.2 5.7.8-4.1 4 1 5.6L12 16.4l-5.1 2.7 1-5.6-4.1-4 5.7-.8z" />
  </svg>
);
export const FlameGlyph = (p: P) => (
  <svg {...base} {...p}>
    <path d="M12 21a6.5 6.5 0 0 0 6.5-6.5c0-3.8-2.7-6-3.8-9.3-.9 2.2-2.1 3.3-3.2 3.8-.3-2.6-1.3-4.7-1.8-6-1.7 3.2-4.2 6-4.2 10V14.5A6.5 6.5 0 0 0 12 21z" />
    <path d="M12 21a2.6 2.6 0 0 1-2.6-2.6c0-1.6 1.4-2.5 2.6-4.2 1.2 1.7 2.6 2.6 2.6 4.2A2.6 2.6 0 0 1 12 21z" />
  </svg>
);
export const CrownGlyph = (p: P) => (
  <svg {...base} {...p}>
    <path d="M4.5 17 3 7.5l5 3.8L12 5l4 6.3 5-3.8L19.5 17z" />
    <path d="M4.5 20.5h15" />
  </svg>
);
export const MoonGlyph = (p: P) => (
  <svg {...base} {...p}>
    <path d="M19.5 14.6A8 8 0 1 1 9.4 4.5a6.5 6.5 0 0 0 10.1 10.1z" />
  </svg>
);
export const TvGlyph = (p: P) => (
  <svg {...base} {...p}>
    <rect x="3" y="6.5" width="18" height="12" rx="2" />
    <path d="M8.5 21.5h7M9 3l3 3.5L15 3" />
  </svg>
);
export const GamesGlyph = (p: P) => (
  <svg {...base} {...p}>
    <rect x="3.5" y="3.5" width="7" height="7" rx="2" />
    <rect x="13.5" y="3.5" width="7" height="7" rx="2" />
    <rect x="3.5" y="13.5" width="7" height="7" rx="2" />
    <rect x="13.5" y="13.5" width="7" height="7" rx="2" {...dot} />
  </svg>
);
export const RestartGlyph = (p: P) => (
  <svg {...base} {...p}>
    <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9" />
    <path d="M4.5 4.5V9H9" />
  </svg>
);
export const BookmarkGlyph = (p: P) => (
  <svg {...base} {...p}>
    <path d="M6.5 4.5A1.5 1.5 0 0 1 8 3h8a1.5 1.5 0 0 1 1.5 1.5V21L12 17.2 6.5 21z" />
  </svg>
);
export const HeartGlyph = RomanceGlyph;
