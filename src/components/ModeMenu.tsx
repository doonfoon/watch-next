"use client";

import { PawPrint } from "./art";

export type HuntMode = "grid" | "swipe";

interface ModeDef {
  id: HuntMode | "night";
  title: string;
  blurb: string;
  badge?: string;
  soon?: boolean;
  icon: React.ReactNode;
}

// Add future games here.
export const MODES: ModeDef[] = [
  {
    id: "grid",
    title: "Browse the pack",
    blurb: "See all 24 matches at once and dig in.",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-6 w-6" aria-hidden="true">
        <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
        <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
        <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
        <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
      </svg>
    ),
  },
  {
    id: "swipe",
    title: "Swipe hunt",
    blurb: "One movie at a time. Keep or pass, and we'll name tonight's kill.",
    badge: "New",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-6 w-6" aria-hidden="true">
        <rect x="6" y="3.5" width="12" height="17" rx="2" transform="rotate(8 12 12)" />
        <path d="M3 12h3M18 12h3" />
      </svg>
    ),
  },
  {
    id: "night",
    title: "Pack night",
    blurb: "Hunt together: friends add picks from a shared link.",
    soon: true,
    icon: <PawPrint className="h-6 w-6" />,
  },
];

/** Choose how to hunt. Picking a mode starts the hunt. */
export function ModeMenu({
  mode,
  disabled,
  loading,
  onPick,
}: {
  mode: HuntMode;
  disabled: boolean;
  loading: boolean;
  onPick: (m: HuntMode) => void;
}) {
  return (
    <div>
      <h3 className="font-display text-lg font-semibold text-mist-50">How do you want to hunt?</h3>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        {MODES.map((m) => {
          const active = m.id === mode;
          if (m.soon) {
            return (
              <div
                key={m.id}
                aria-disabled="true"
                className="flex flex-col gap-2 rounded-2xl border border-dashed border-white/10 p-4 text-mist-500"
              >
                <div className="flex items-center justify-between">
                  {m.icon}
                  <span className="rounded-full bg-white/5 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider">
                    Coming soon
                  </span>
                </div>
                <div className="font-display font-semibold text-mist-400">{m.title}</div>
                <p className="text-sm">{m.blurb}</p>
              </div>
            );
          }
          return (
            <button
              key={m.id}
              onClick={() => onPick(m.id as HuntMode)}
              disabled={disabled || loading}
              aria-pressed={active}
              className={`group flex flex-col gap-2 rounded-2xl border p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${
                active
                  ? "border-amber-glow-400/70 bg-amber-glow-400/10 shadow-lg shadow-amber-glow-500/10"
                  : "border-white/10 bg-night-850/70 hover:border-amber-glow-400/40 hover:bg-night-800"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className={active ? "text-amber-glow-300" : "text-mist-300 group-hover:text-amber-glow-300"}>{m.icon}</span>
                {m.badge && (
                  <span className="rounded-full bg-amber-glow-400 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-night-950">
                    {m.badge}
                  </span>
                )}
              </div>
              <div className="font-display text-lg font-semibold text-mist-50">{m.title}</div>
              <p className="text-sm text-mist-400">{m.blurb}</p>
              <span className={`mt-1 text-sm font-semibold ${active ? "text-amber-glow-300" : "text-mist-300"}`}>
                {loading && active ? "Hunting…" : "Start →"}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Small switch shown above results to change mode without searching again. */
export function ModeSwitch({ mode, onChange }: { mode: HuntMode; onChange: (m: HuntMode) => void }) {
  return (
    <div className="inline-flex rounded-xl border border-white/10 bg-night-850/70 p-1 text-sm" role="tablist" aria-label="Results view">
      {MODES.filter((m) => !m.soon).map((m) => (
        <button
          key={m.id}
          role="tab"
          aria-selected={mode === m.id}
          onClick={() => onChange(m.id as HuntMode)}
          className={`rounded-lg px-3 py-1.5 font-semibold transition ${
            mode === m.id ? "bg-amber-glow-400 text-night-950" : "text-mist-300 hover:text-mist-50"
          }`}
        >
          {m.title}
        </button>
      ))}
    </div>
  );
}
