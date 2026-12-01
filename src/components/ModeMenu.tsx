"use client";

import { PawPrint } from "./art";

/** The site's top-level experiences. Add future games here. */
export type AppMode = "pack" | "swipe" | "letterboxd";

interface ModeDef {
  id: AppMode | "night";
  title: string;
  blurb: string;
  badge?: string;
  soon?: boolean;
  icon: React.ReactNode;
}

export const APP_MODES: ModeDef[] = [
  {
    id: "pack",
    title: "Start from favorites",
    blurb: "Pick 2–5 movies you love",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5" aria-hidden="true">
        <rect x="3.5" y="5" width="5" height="14" rx="1.2" />
        <rect x="9.5" y="5" width="5" height="14" rx="1.2" />
        <rect x="15.5" y="5" width="5" height="14" rx="1.2" />
      </svg>
    ),
  },
  {
    id: "swipe",
    title: "Swipe hunt",
    blurb: "Pick a genre and swipe",
    badge: "New",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5" aria-hidden="true">
        <rect x="6" y="3.5" width="12" height="17" rx="2" transform="rotate(8 12 12)" />
        <path d="M2.5 12h3M18.5 12h3" />
      </svg>
    ),
  },
  {
    id: "letterboxd",
    title: "Letterboxd pick",
    blurb: "From your watchlist and ratings",
    badge: "New",
    icon: (
      <span aria-hidden="true" className="flex h-5 w-5 items-center justify-center gap-[3px]">
        <span className="h-[5px] w-[5px] rounded-full bg-[#ff8000]" />
        <span className="h-[5px] w-[5px] rounded-full bg-[#00e054]" />
        <span className="h-[5px] w-[5px] rounded-full bg-[#40bcf4]" />
      </span>
    ),
  },
  {
    id: "night",
    title: "Pack night",
    blurb: "Pick with friends",
    soon: true,
    icon: <PawPrint className="h-5 w-5" />,
  },
];

/** Tabs at the top of the page for choosing how to find a movie. */
export function AppModes({ mode, onChange }: { mode: AppMode; onChange: (m: AppMode) => void }) {
  return (
    <div role="tablist" aria-label="How do you want to find a movie?" className="grid gap-2 sm:grid-cols-2">
      {APP_MODES.map((m) => {
        const active = m.id === mode;
        if (m.soon) {
          return (
            <div
              key={m.id}
              aria-disabled="true"
              className="flex items-center gap-3 rounded-2xl border border-dashed border-white/10 bg-night-950/40 px-4 py-3 text-mist-500 backdrop-blur"
            >
              {m.icon}
              <span className="min-w-0">
                <span className="flex items-center gap-2 font-display font-semibold text-mist-400">
                  {m.title}
                  <span className="rounded-full bg-white/5 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider">
                    Soon
                  </span>
                </span>
                <span className="block truncate text-xs">{m.blurb}</span>
              </span>
            </div>
          );
        }
        return (
          <button
            key={m.id}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(m.id as AppMode)}
            className={`flex items-center gap-3 rounded-2xl border px-4 py-3 text-left backdrop-blur transition ${
              active
                ? "border-amber-glow-400/70 bg-amber-glow-400/15 shadow-lg shadow-amber-glow-500/10"
                : "border-white/10 bg-night-950/50 hover:border-amber-glow-400/40 hover:bg-night-900/70"
            }`}
          >
            <span className={active ? "text-amber-glow-300" : "text-mist-300"}>{m.icon}</span>
            <span className="min-w-0">
              <span className="flex items-center gap-2 font-display font-semibold text-mist-50">
                {m.title}
                {m.badge && (
                  <span className="rounded-full bg-amber-glow-400 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-night-950">
                    {m.badge}
                  </span>
                )}
              </span>
              <span className="block truncate text-xs text-mist-400">{m.blurb}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
