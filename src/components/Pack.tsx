"use client";

/* eslint-disable @next/next/no-img-element -- TMDB posters are already sized by the CDN */

import { PawPrint } from "./art";
import { XIcon } from "./icons";
import type { Movie } from "./types";

export const MIN_PACK = 2;
export const MAX_PACK = 5;

/** Poster slots for the movies in the pack. Two are required, the rest optional. */
export function Pack({
  picks,
  onRemove,
  onAddClick,
}: {
  picks: Movie[];
  onRemove: (id: number) => void;
  onAddClick: () => void;
}) {
  const slots = Math.max(3, Math.min(MAX_PACK, picks.length + 1));

  return (
    <ol className="grid grid-cols-3 gap-3 sm:grid-cols-5 sm:gap-4">
      {Array.from({ length: slots }, (_, i) => {
        const m = picks[i];
        if (!m) {
          const required = i < MIN_PACK;
          return (
            <li key={`empty-${i}`} className="animate-rise" style={{ animationDelay: `${i * 40}ms` }}>
              <button
                onClick={onAddClick}
                className={`group flex aspect-[2/3] w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed text-center transition ${
                  required
                    ? "border-night-500 text-mist-400 hover:border-amber-glow-400/70 hover:text-amber-glow-300"
                    : "border-night-700 text-mist-500 hover:border-night-500 hover:text-mist-300"
                }`}
              >
                <PawPrint className="h-7 w-7 opacity-60 transition group-hover:scale-110 group-hover:opacity-100" />
                <span className="px-2 text-xs font-medium sm:text-sm">
                  {required ? "Add a movie" : "Optional"}
                </span>
              </button>
            </li>
          );
        }
        return (
          <li
            key={m.id}
            className="group relative aspect-[2/3] animate-rise overflow-hidden rounded-2xl bg-night-800 shadow-lg shadow-black/40 ring-1 ring-white/10"
          >
            {m.poster ? (
              <img src={m.poster} alt="" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full items-center justify-center p-3 text-center font-display text-mist-300">
                {m.title}
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-night-950 via-night-950/80 to-transparent p-2.5 pt-10">
              <div className="line-clamp-2 text-xs font-semibold leading-tight text-mist-50 sm:text-sm">{m.title}</div>
              {m.year && <div className="text-[11px] text-mist-400 sm:text-xs">{m.year}</div>}
            </div>
            <button
              onClick={() => onRemove(m.id)}
              aria-label={`Remove ${m.title} from pack`}
              title="Remove from pack"
              className="absolute right-1.5 top-1.5 rounded-full bg-night-950/80 p-1.5 text-mist-300 ring-1 ring-white/10 backdrop-blur transition hover:bg-night-950 hover:text-white sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
            >
              <XIcon className="h-3.5 w-3.5" />
            </button>
          </li>
        );
      })}
    </ol>
  );
}
