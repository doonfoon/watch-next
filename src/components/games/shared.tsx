"use client";

import { useEffect, useState, type ReactNode } from "react";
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
  { id: "cast", emoji: "🎭", name: "Cast Reveal", blurb: "Actors appear one at a time, least famous first. Name the movie in as few as you can." },
  { id: "year", emoji: "🎯", name: "Year Dart", blurb: "Slide to the year each poster came out. Closer means more points." },
  { id: "pixel", emoji: "🧩", name: "Pixel Poster", blurb: "A blocky poster gets sharper with every guess. Fewer guesses, more points." },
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

/** Animate a number toward its target (ease-out). */
export function useCountUp(target: number, ms = 450, initial?: number): number {
  const [shown, setShown] = useState(initial ?? target);
  useEffect(() => {
    const from = shown;
    if (from === target) return;
    const start = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / ms);
      setShown(Math.round(from + (target - from) * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, ms]);
  return shown;
}

/** A small labelled stat, e.g. "Round 2/5". The value pops when it changes. */
export function Stat({ label, children, accent = false }: { label: string; children: ReactNode; accent?: boolean }) {
  return (
    <div className="rounded-xl border border-white/[0.07] bg-night-850/70 px-3 py-1.5">
      <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-mist-500">{label}</div>
      <div className={`font-display text-lg font-semibold leading-tight tabular-nums ${accent ? "text-amber-glow-300" : "text-mist-50"}`}>{children}</div>
    </div>
  );
}

/** Crossed-out wrong guesses. */
export function WrongGuesses({ titles }: { titles: string[] }) {
  if (!titles.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5" aria-label="Wrong guesses">
      {titles.map((w, i) => (
        <span key={i} className="animate-pop rounded-full bg-red-500/10 px-2.5 py-0.5 text-xs text-red-300 line-through ring-1 ring-red-400/25">
          {w}
        </span>
      ))}
    </div>
  );
}

export const ghostButton =
  "rounded-xl border border-white/10 px-3.5 py-2 text-sm text-mist-200 transition hover:border-white/25 hover:text-mist-50 active:scale-95 disabled:opacity-40";
