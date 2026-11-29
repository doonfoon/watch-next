"use client";

import { useEffect, useState, type ComponentType, type ReactNode, type SVGProps } from "react";
import { CastGlyph, DartGlyph, DoubleFeatureGlyph, PixelGlyph } from "../glyphs";
import { normalizeTitle } from "@/lib/titles";
import type { DailyMovie } from "@/lib/daily";

export type GameId = "cast" | "year" | "pixel" | "hl";

/** One step of a run, drawn as a small tile on the summary. */
export type Mark = "bull" | "hit" | "close" | "miss" | "used" | "empty" | "hint";

export interface GameResult {
  /** Short score for the share card, e.g. "actor 3/8" or "21,450 / 25,000". */
  label: string;
  /** 0–1, used for the overall score. */
  ratio: number;
  /** Tile summary of the run. */
  marks?: Mark[];
}

export const GAMES: { id: GameId; Icon: ComponentType<SVGProps<SVGSVGElement>>; name: string; blurb: string }[] = [
  { id: "cast", Icon: CastGlyph, name: "Cast Reveal", blurb: "Actors appear one at a time, least famous first. Name the movie in as few as you can." },
  { id: "year", Icon: DartGlyph, name: "Year Dart", blurb: "Slide to the year each poster came out. Closer means more points." },
  { id: "pixel", Icon: PixelGlyph, name: "Pixel Poster", blurb: "A blocky poster gets sharper with every guess. Fewer guesses, more points." },
  {
    id: "hl",
    Icon: DoubleFeatureGlyph,
    name: "Double Feature",
    blurb: "Two movies, one question: higher rated, longer, older or bigger at the box office? One miss ends it.",
  },
];

const MARK_STYLE: Record<Mark, string> = {
  bull: "bg-emerald-400 ring-2 ring-emerald-400/30 ring-offset-0",
  hit: "bg-emerald-400",
  close: "bg-amber-glow-400",
  miss: "bg-red-400",
  used: "bg-mist-500/50",
  empty: "border border-white/15",
  hint: "border border-amber-glow-400/70 bg-amber-glow-400/15",
};

/** A row of small tiles: green hit, amber close, red miss, grey used, outline unused. */
export function Marks({ marks, size = "sm", animate = false }: { marks: Mark[]; size?: "sm" | "md"; animate?: boolean }) {
  const box = size === "md" ? "h-4 w-4 rounded-[5px]" : "h-3 w-3 rounded-[4px]";
  return (
    <div className="flex flex-wrap items-center gap-1" aria-hidden="true">
      {marks.map((m, k) => (
        <span
          key={k}
          className={`${box} ${MARK_STYLE[m]} ${animate ? "animate-pop" : ""} ${m === "hint" && k > 0 && marks[k - 1] !== "hint" ? "ml-1.5" : ""}`}
          style={animate ? { animationDelay: `${k * 40}ms` } : undefined}
        />
      ))}
    </div>
  );
}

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
