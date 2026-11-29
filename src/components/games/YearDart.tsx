"use client";

/* eslint-disable @next/next/no-img-element -- TMDB posters */

import { useState } from "react";
import type { YearDartRound } from "@/lib/daily";
import { Stat, useCountUp, type GameResult } from "./shared";

const MIN_YEAR = 1920;
const MAX_YEAR = new Date().getFullYear();
const PER_ROUND = 5000;
const START = 1995;

/** 5,000 for a bullseye, ~4,000 one year off, ~1,600 five off, ~500 ten off. */
export const yearPoints = (diff: number) => Math.round(PER_ROUND * Math.exp(-Math.abs(diff) / 4.5));

const square = (diff: number) => (diff === 0 ? "🎯" : diff <= 2 ? "🟩" : diff <= 6 ? "🟨" : "🟥");
const verdict = (diff: number) =>
  diff === 0 ? "Bullseye! 🎯" : diff <= 2 ? "So close! 🔥" : diff <= 5 ? "Warm" : diff <= 10 ? "Lukewarm" : "Cold 🥶";

const frac = (y: number) => (y - MIN_YEAR) / (MAX_YEAR - MIN_YEAR);
/** Where a year sits on the track. The 28px thumb's centre runs from 14px to (width − 14px). */
const pos = (y: number) => `calc(14px + (100% - 28px) * ${frac(y)})`;
const DECADES = Array.from({ length: Math.floor((MAX_YEAR - MIN_YEAR) / 10) + 1 }, (_, k) => MIN_YEAR + k * 10);

export function YearDart({ rounds, onDone }: { rounds: YearDartRound[]; onDone: (r: GameResult) => void }) {
  const [i, setI] = useState(0);
  const [guess, setGuess] = useState(START);
  const [scores, setScores] = useState<{ diff: number; points: number; guess: number }[]>([]);
  const locked = scores.length > i;
  const round = rounds[i];
  const done = scores.length === rounds.length;
  const total = scores.reduce((a, s) => a + s.points, 0);
  const max = rounds.length * PER_ROUND;
  const shownTotal = useCountUp(total, 700);
  const last = scores[i];
  const shownPoints = useCountUp(locked ? last.points : 0, 650);

  function lockIn() {
    const diff = Math.abs(guess - round.movie.year);
    const next = [...scores, { diff, points: yearPoints(diff), guess }];
    setScores(next);
    if (next.length === rounds.length) {
      const sum = next.reduce((a, s) => a + s.points, 0);
      onDone({
        label: `${sum.toLocaleString("en-US")} / ${max.toLocaleString("en-US")}`,
        ratio: sum / max,
        squares: next.map((s) => square(s.diff)).join(""),
      });
    }
  }

  function nextRound() {
    setI((x) => x + 1);
    setGuess(START);
  }

  const nudge = (d: number) => setGuess((g) => Math.min(MAX_YEAR, Math.max(MIN_YEAR, g + d)));

  if (!round) return null;

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <Stat label="Poster">
          {i + 1}
          <span className="text-mist-500">/{rounds.length}</span>
        </Stat>
        <Stat label="Score" accent>
          {shownTotal.toLocaleString("en-US")}
          <span className="text-sm text-mist-500"> / {max.toLocaleString("en-US")}</span>
        </Stat>
      </div>

      <div className="mt-5 flex flex-col items-center gap-6 sm:flex-row sm:items-stretch">
        <div key={round.movie.id} className="w-40 flex-none animate-card-in sm:w-48">
          <div className="relative">
            {round.movie.poster ? (
              <img src={round.movie.poster} alt="" className="w-full rounded-2xl shadow-2xl shadow-black/60 ring-1 ring-white/10" />
            ) : (
              <div className="flex aspect-[2/3] items-center justify-center rounded-2xl bg-night-700 p-3 text-center font-display">{round.movie.title}</div>
            )}
            {locked && (
              <span className="absolute -right-3 -top-3 animate-pop rounded-full bg-emerald-400 px-3 py-1 font-display text-lg font-bold text-night-950 shadow-lg">
                {round.movie.year}
              </span>
            )}
          </div>
        </div>

        <div className="flex w-full min-w-0 flex-1 flex-col">
          <h3 key={`t-${i}`} className="animate-fade-in font-display text-2xl font-semibold leading-tight text-mist-50">
            {round.movie.title}
          </h3>
          <p className="text-sm text-mist-400">What year did it come out?</p>

          <div className="mt-4 flex items-center justify-center gap-3">
            <button
              onClick={() => nudge(-1)}
              disabled={locked}
              aria-label="One year earlier"
              className="h-10 w-10 rounded-full border border-white/10 text-xl text-mist-300 transition hover:border-white/25 active:scale-90 disabled:opacity-30"
            >
              −
            </button>
            <div className={`w-36 text-center font-display text-6xl font-bold tabular-nums transition-colors ${locked ? "text-mist-500" : "text-amber-glow-300"}`}>
              {locked ? last.guess : guess}
            </div>
            <button
              onClick={() => nudge(1)}
              disabled={locked}
              aria-label="One year later"
              className="h-10 w-10 rounded-full border border-white/10 text-xl text-mist-300 transition hover:border-white/25 active:scale-90 disabled:opacity-30"
            >
              +
            </button>
          </div>

          <div className="relative mt-3">
            {/* miss band between guess and answer */}
            {locked && last.diff > 0 && (
              <span
                className="absolute top-[17px] h-1.5 animate-fade-in rounded-full bg-red-400/50"
                style={{
                  left: pos(Math.min(last.guess, round.movie.year)),
                  width: `calc((100% - 28px) * ${Math.abs(frac(last.guess) - frac(round.movie.year))})`,
                }}
              />
            )}
            <input
              type="range"
              min={MIN_YEAR}
              max={MAX_YEAR}
              value={locked ? last.guess : guess}
              disabled={locked}
              onChange={(e) => setGuess(Number(e.target.value))}
              aria-label="Release year"
              className="dart-range relative w-full"
            />
            {locked && (
              <span
                className="pointer-events-none absolute top-[9px] -ml-[11px] h-[22px] w-[22px] animate-pop rounded-full border-4 border-night-950 bg-emerald-400 shadow-[0_0_0_2px_rgb(52_211_153),0_0_18px_rgb(52_211_153/0.6)]"
                style={{ left: pos(round.movie.year) }}
                title={`Actual: ${round.movie.year}`}
              />
            )}
            <div className="relative h-4">
              {DECADES.map((d) => (
                <span key={d} className="absolute -translate-x-1/2 text-[10px] tabular-nums text-mist-500" style={{ left: pos(d) }}>
                  {d % 20 === 0 || d === MIN_YEAR ? `'${String(d).slice(2)}` : "·"}
                </span>
              ))}
            </div>
          </div>
          <div className="mt-2 flex justify-center gap-2">
            {[-10, -5, 5, 10].map((d) => (
              <button
                key={d}
                disabled={locked}
                onClick={() => nudge(d)}
                className="rounded-lg border border-white/10 px-2.5 py-1 text-xs tabular-nums text-mist-400 transition hover:border-white/25 hover:text-mist-100 active:scale-95 disabled:opacity-30"
              >
                {d > 0 ? `+${d}` : d}
              </button>
            ))}
          </div>

          <div className="mt-auto pt-5">
            {!locked ? (
              <button
                onClick={lockIn}
                className="w-full rounded-2xl bg-amber-glow-400 py-3 font-display text-lg font-semibold text-night-950 shadow-lg shadow-amber-glow-400/20 transition hover:bg-amber-glow-300 active:scale-[0.98]"
              >
                Lock in {guess}
              </button>
            ) : (
              <div className="flex animate-rise items-center justify-between gap-3 rounded-2xl border border-white/10 bg-night-850 p-4">
                <div>
                  <p className="font-display text-lg font-semibold text-mist-50">{verdict(last.diff)}</p>
                  <p className="text-sm text-mist-400">
                    {last.diff === 0 ? "Right on the year." : `${last.diff} year${last.diff === 1 ? "" : "s"} off`}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-display text-3xl font-bold tabular-nums text-amber-glow-300">+{shownPoints.toLocaleString("en-US")}</p>
                  {!done && (
                    <button onClick={nextRound} className="mt-1 text-sm font-semibold text-mist-200 transition hover:text-mist-50">
                      Next poster →
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="mt-6 flex justify-center gap-2" aria-hidden="true">
        {rounds.map((_, k) => (
          <span
            key={k}
            className={`flex h-7 w-7 items-center justify-center rounded-lg text-sm transition ${
              k < scores.length ? "bg-night-700" : k === i ? "bg-night-800 ring-1 ring-amber-glow-400/50" : "bg-night-850"
            }`}
          >
            {k < scores.length ? <span className="animate-pop">{square(scores[k].diff)}</span> : ""}
          </span>
        ))}
      </div>
    </div>
  );
}
