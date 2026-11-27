"use client";

import type { Trait, TraitCategory } from "./types";

const LABEL: Record<TraitCategory, string> = {
  genre: "Genre",
  keyword: "Vibe & themes",
  director: "Director",
  writer: "Writer",
  cast: "Cast",
  era: "Era",
  language: "Language",
};
const ORDER: TraitCategory[] = ["genre", "keyword", "director", "writer", "cast", "era", "language"];

/** What the pack has in common. Each trait toggles on/off. */
export function Traits({
  traits,
  summary,
  disabled,
  onToggle,
  busy,
}: {
  traits: Trait[];
  summary: string | null;
  disabled: string[];
  onToggle: (id: string) => void;
  busy: boolean;
}) {
  if (traits.length === 0) {
    return (
      <div className="rounded-3xl border border-white/[0.07] bg-night-850/70 p-5 text-sm text-mist-400">
        These movies don&apos;t share much, so we hunted for movies close to any of them. For sharper results, pick
        movies that have something in common.
      </div>
    );
  }
  const ignored = disabled.filter((id) => traits.some((t) => t.id === id)).length;

  return (
    <div className="rounded-3xl border border-white/[0.07] bg-night-850/70 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-xl font-semibold text-mist-50">What your pack shares</h2>
        <p className="text-sm text-mist-400">
          {ignored ? `${ignored} ignored · ` : ""}Tap a trait to stop hunting for it
        </p>
      </div>
      {summary && (
        <p className="mt-3 font-display text-lg leading-snug text-frost-200 sm:text-xl">
          <span className="text-mist-400">Your pack: </span>
          {summary}
        </p>
      )}
      <dl className="mt-4 space-y-3">
        {ORDER.map((cat) => {
          const ts = traits.filter((t) => t.category === cat);
          if (!ts.length) return null;
          return (
            <div key={cat} className="flex flex-col gap-1.5 sm:flex-row sm:items-baseline sm:gap-3">
              <dt className="w-28 flex-none text-[11px] font-semibold uppercase tracking-[0.12em] text-mist-500">
                {LABEL[cat]}
              </dt>
              <dd className="flex flex-wrap gap-1.5">
                {ts.map((t) => {
                  const off = disabled.includes(t.id);
                  return (
                    <button
                      key={t.id}
                      onClick={() => onToggle(t.id)}
                      disabled={busy}
                      aria-pressed={!off}
                      title={`${off ? "Ignored. " : ""}Shared by ${t.movies.join(", ")}`}
                      className={`group inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition disabled:cursor-wait ${
                        off
                          ? "border-white/[0.06] text-mist-500 line-through decoration-mist-500/60"
                          : "border-frost-400/40 bg-frost-400/10 text-frost-200 hover:border-frost-300/70 hover:bg-frost-400/20"
                      }`}
                    >
                      {t.label}
                      {t.count < t.total && (
                        <span className={`text-[11px] ${off ? "text-mist-500" : "text-frost-400"}`}>
                          {t.count}/{t.total}
                        </span>
                      )}
                    </button>
                  );
                })}
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}
