"use client";

import { useRef } from "react";
import { CheckIcon, StarIcon } from "./icons";

const SUGGESTIONS = [
  "funnier",
  "darker",
  "shorter",
  "more recent",
  "older",
  "less violent",
  "not in English",
  "hidden gems",
];
export const IMDB_OPTIONS = [0, 6, 6.5, 7, 7.5, 8, 8.5];
export const TMDB_OPTIONS = [0, 6, 6.5, 7, 7.5, 8];

const phrasesOf = (text: string) =>
  text
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);

/** "Like these, but…" with toggle chips, plus minimum rating filters. */
export function Refine({
  modifier,
  setModifier,
  minImdb,
  setMinImdb,
  minTmdb,
  setMinTmdb,
  imdbEnabled,
  onSubmit,
  extra,
}: {
  modifier: string;
  setModifier: (v: string) => void;
  minImdb: number;
  setMinImdb: (v: number) => void;
  minTmdb: number;
  setMinTmdb: (v: number) => void;
  imdbEnabled: boolean;
  onSubmit: () => void;
  /** Extra controls shown along the bottom of the panel. */
  extra?: React.ReactNode;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const current = phrasesOf(modifier).map((p) => p.toLowerCase());

  function toggle(phrase: string) {
    const parts = phrasesOf(modifier);
    const on = parts.some((p) => p.toLowerCase() === phrase.toLowerCase());
    setModifier((on ? parts.filter((p) => p.toLowerCase() !== phrase.toLowerCase()) : [...parts, phrase]).join(", "));
  }

  function addNotLike() {
    const parts = phrasesOf(modifier);
    setModifier([...parts, "not like "].join(", "));
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    });
  }

  const select =
    "appearance-none rounded-xl border border-white/10 bg-night-900 py-2 pl-8 pr-7 text-sm text-mist-100 outline-none transition hover:border-white/20 focus:border-amber-glow-400/70 disabled:cursor-not-allowed disabled:opacity-40";

  return (
    <div className="rounded-3xl border border-white/[0.07] bg-night-850/70 p-4 sm:p-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-6">
        <div className="min-w-0 flex-1">
          <label htmlFor="modifier" className="font-display text-base font-semibold text-mist-50">
            Like these, but…{" "}
            <span className="font-sans text-sm font-normal text-mist-500">optional</span>
          </label>
          <input
            ref={inputRef}
            id="modifier"
            value={modifier}
            maxLength={200}
            onChange={(e) => setModifier(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && onSubmit()}
            placeholder="shorter, from the 80s, not like Tenet…"
            className="mt-2 w-full rounded-xl border border-white/10 bg-night-900 px-3.5 py-2.5 text-mist-50 outline-none transition placeholder:text-mist-500 focus:border-amber-glow-400/70"
          />
          <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Quick tweaks">
            {SUGGESTIONS.map((s) => {
              const on = current.includes(s.toLowerCase());
              return (
                <button
                  key={s}
                  aria-pressed={on}
                  onClick={() => toggle(s)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition sm:text-sm ${
                    on
                      ? "border-amber-glow-400/60 bg-amber-glow-400/15 text-amber-glow-200"
                      : "border-white/10 text-mist-300 hover:border-white/25 hover:text-mist-50"
                  }`}
                >
                  {on && <CheckIcon className="-ml-0.5 mr-1 inline h-3.5 w-3.5 align-[-2px]" strokeWidth={2.4} />}
                  {s}
                </button>
              );
            })}
            <button
              onClick={addNotLike}
              className="rounded-full border border-dashed border-white/15 px-3 py-1 text-xs font-medium text-mist-400 transition hover:border-white/30 hover:text-mist-50 sm:text-sm"
            >
              not like…
            </button>
          </div>
        </div>

        <fieldset className="flex flex-none gap-3">
          <legend className="sr-only">Minimum ratings</legend>
          {[
            {
              id: "imdb",
              label: "Min IMDb",
              value: minImdb,
              set: setMinImdb,
              options: IMDB_OPTIONS,
              disabled: !imdbEnabled,
            },
            { id: "tmdb", label: "Min TMDB", value: minTmdb, set: setMinTmdb, options: TMDB_OPTIONS, disabled: false },
          ].map((f) => (
            <label key={f.id} className="block" title={f.disabled ? "Needs an OMDb API key on the server" : undefined}>
              <span className="font-display text-sm font-semibold text-mist-300">{f.label}</span>
              <div className="relative mt-2">
                <StarIcon className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-amber-glow-400" />
                <select
                  value={f.value}
                  disabled={f.disabled}
                  onChange={(e) => f.set(Number(e.target.value))}
                  className={select}
                >
                  {f.options.map((v) => (
                    <option key={v} value={v}>
                      {v ? `${v}+` : "Any"}
                    </option>
                  ))}
                </select>
                <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-mist-500">
                  ▾
                </span>
              </div>
            </label>
          ))}
        </fieldset>
      </div>
      {extra && <div className="mt-4 border-t border-white/[0.06] pt-4">{extra}</div>}
    </div>
  );
}
