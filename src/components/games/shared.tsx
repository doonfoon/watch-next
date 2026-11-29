"use client";

import { normalizeTitle } from "@/lib/titles";
import type { DailyMovie } from "@/lib/daily";

export type GameId = "cast" | "year" | "pixel" | "hl";

export interface GameResult {
  /** Short score for the share card, e.g. "actor 3/8" or "21,450 / 25,000". */
  label: string;
  /** 0–1, used for the end-of-day summary. */
  ratio: number;
  /** Emoji summary of the run, e.g. "🟩🟩🟨⬛🟩" (optional). */
  squares?: string;
}

export const GAMES: { id: GameId; emoji: string; name: string; blurb: string }[] = [
  { id: "cast", emoji: "🎭", name: "Cast Reveal", blurb: "Actors appear one at a time, least famous first. Name the movie early." },
  { id: "year", emoji: "🎯", name: "Year Dart", blurb: "Slide to the year each poster came out. Closer means more points." },
  { id: "pixel", emoji: "🧩", name: "Pixel Poster", blurb: "A blocky poster sharpens every few seconds. Guess it fast." },
  { id: "hl", emoji: "🎬", name: "Higher or Lower", blurb: "Pick the higher-rated, longer, older or bigger earner. One miss ends it." },
];

/** Did the player pick the answer? Same TMDB id, or same title and year (remasters, re-releases). */
export function isCorrect(guess: { id: number; title: string; year: string | null }, answer: DailyMovie): boolean {
  if (guess.id === answer.id) return true;
  return normalizeTitle(guess.title) === normalizeTitle(answer.title) && Number(guess.year) === answer.year;
}

/** Big poster + title for "the answer was…". */
export function AnswerCard({ movie, solved, line }: { movie: DailyMovie; solved: boolean; line: string }) {
  return (
    <div
      className={`flex animate-rise items-center gap-4 rounded-2xl border p-4 ${
        solved ? "border-emerald-400/40 bg-emerald-400/10" : "border-red-400/30 bg-red-500/10"
      }`}
    >
      {movie.poster && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={movie.poster} alt="" className="h-24 w-16 flex-none animate-flip-in rounded-lg object-cover ring-1 ring-white/10" />
      )}
      <div>
        <p className={`text-sm font-semibold ${solved ? "text-emerald-300" : "text-red-300"}`}>{line}</p>
        <p className="font-display text-xl font-semibold text-mist-50">
          {movie.title} <span className="font-normal text-mist-400">({movie.year})</span>
        </p>
      </div>
    </div>
  );
}
