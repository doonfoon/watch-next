"use client";

import type { Trait, TraitCategory } from "./types";
import { StarIcon } from "./icons";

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

type State = "normal" | "required" | "ignored";

/**
 * What the pack has in common. Tapping a trait cycles it:
 * normal → must-have (every result needs it) → ignored → normal.
 */
export function Traits({
  traits,
  summary,
  disabled,
  required,
  onToggle,
  busy,
}: {
  traits: Trait[];
  summary: string | null;
  disabled: string[];
  required: string[];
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
  const stateOf = (id: string): State =>
    required.includes(id) ? "required" : disabled.includes(id) ? "ignored" : "normal";
  const counts = {
    required: traits.filter((t) => stateOf(t.id) === "required").length,
    ignored: traits.filter((t) => stateOf(t.id) === "ignored").length,
  };

  return (
    <div className="rounded-3xl border border-white/[0.07] bg-night-850/70 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-xl font-semibold text-mist-50">What your pack shares</h2>
        <p className="text-sm text-mist-400">
          {[counts.required && `${counts.required} must-have`, counts.ignored && `${counts.ignored} ignored`]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      {summary && (
        <p className="mt-3 font-display text-lg leading-snug text-frost-200 sm:text-xl">
          <span className="text-mist-400">Your pack: </span>
          {summary}
        </p>
      )}

      <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-mist-500">
        <span>Tap a trait to change it:</span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full border border-frost-400/60 bg-frost-400/20" /> counts
        </span>
        <span>→</span>
        <span className="inline-flex items-center gap-1 text-amber-glow-300">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-glow-400" /> must-have
        </span>
        <span>→</span>
        <span className="inline-flex items-center gap-1 line-through">ignored</span>
      </p>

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
                  const state = stateOf(t.id);
                  const hint =
                    state === "normal"
                      ? "Tap to make it a must-have"
                      : state === "required"
                        ? "Must-have. Tap to ignore it"
                        : "Ignored. Tap to count it again";
                  return (
                    <button
                      key={t.id}
                      onClick={() => onToggle(t.id)}
                      disabled={busy}
                      aria-label={`${t.label}: ${state === "required" ? "must-have" : state}. ${hint}`}
                      title={`${hint}. Shared by ${t.movies.join(", ")}`}
                      className={`group inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition disabled:cursor-wait ${
                        state === "ignored"
                          ? "border-white/[0.06] text-mist-500 line-through decoration-mist-500/60"
                          : state === "required"
                            ? "border-amber-glow-400/70 bg-amber-glow-400/20 font-semibold text-amber-glow-200 ring-1 ring-amber-glow-400/30"
                            : "border-frost-400/40 bg-frost-400/10 text-frost-200 hover:border-frost-300/70 hover:bg-frost-400/20"
                      }`}
                    >
                      {state === "required" && <StarIcon className="h-3 w-3" />}
                      {t.label}
                      {t.count < t.total && (
                        <span
                          className={`text-[11px] ${
                            state === "ignored" ? "text-mist-500" : state === "required" ? "text-amber-glow-300" : "text-frost-400"
                          }`}
                        >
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
