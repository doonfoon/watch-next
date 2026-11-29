"use client";

/* eslint-disable @next/next/no-img-element -- TMDB posters */

import { useEffect, useState } from "react";
import type { YearDartRound } from "@/lib/daily";
import type { GameResult } from "./shared";

const MIN_YEAR = 1920;
const MAX_YEAR = new Date().getFullYear();
const PER_ROUND = 5000;

/** 5,000 for a bullseye, ~4,000 one year off, ~1,600 five off, ~500 ten off. */
export const yearPoints = (diff: number) => Math.round(PER_ROUND * Math.exp(-Math.abs(diff) / 4.5));

const square = (diff: number) => (diff === 0 ? "🎯" : diff <= 2 ? "🟩" : diff <= 6 ? "🟨" : "🟥");

export function YearDart({ rounds, onDone }: { rounds: YearDartRound[]; onDone: (r: GameResult) => void }) {
  const [i, setI] = useState(0);
  const [guess, setGuess] = useState(1995);
  const [locked, setLocked] = useState(false);
  const [scores, setScores] = useState<{ diff: number; points: number }[]>([]);
  const [shownPoints, setShownPoints] = useState(0);
  const round = rounds[i];
  const done = scores.length === rounds.length;
  const total = scores.reduce((a, s) => a + s.points, 0);
  const max = rounds.length * PER_ROUND;

  // Count the points up after each guess.
  useEffect(() => {
    if (!locked) return;
    const target = scores[scores.length - 1]?.points ?? 0;
    let frame = 0;
    const steps = 18;
    const t = setInterval(() => {
      frame++;
      setShownPoints(Math.round((target * frame) / steps));
      if (frame >= steps) clearInterval(t);
    }, 22);
    return () => clearInterval(t);
  }, [locked, scores]);

  function lockIn() {
    const diff = Math.abs(guess - round.movie.year);
    const next = [...scores, { diff, points: yearPoints(diff) }];
    setScores(next);
    setLocked(true);
    if (next.length === rounds.length) {
      const sum = next.reduce((a, s) => a + s.points, 0);
      onDone({ label: `${sum.toLocaleString("en-US")} / ${max.toLocaleString("en-US")}`, ratio: sum / max, squares: next.map((s) => square(s.diff)).join("") });
    }
  }

  function nextRound() {
    setI((x) => x + 1);
    setLocked(false);
    setShownPoints(0);
    setGuess(1995);
  }

  if (!round) return null;
  const last = scores[scores.length - 1];
  const pct = (y: number) => ((y - MIN_YEAR) / (MAX_YEAR - MIN_YEAR)) * 100;

  return (
    <div>
      <div className="flex items-center justify-between text-sm text-mist-400">
        <span>
          Round <span className="font-semibold text-mist-100">{i + 1}</span> of {rounds.length}
        </span>
        <span className="tabular-nums">
          {total.toLocaleString("en-US")} <span className="text-mist-500">/ {max.toLocaleString("en-US")}</span>
        </span>
      </div>

      <div className="mt-4 flex flex-col items-center gap-5 sm:flex-row sm:items-start">
        <div key={round.movie.id} className="w-40 flex-none animate-card-in sm:w-48">
          {round.movie.poster ? (
            <img src={round.movie.poster} alt="" className="w-full rounded-2xl shadow-xl shadow-black/50 ring-1 ring-white/10" />
          ) : (
            <div className="flex aspect-[2/3] items-center justify-center rounded-2xl bg-night-700 p-3 text-center font-display">{round.movie.title}</div>
          )}
        </div>
        <div className="w-full min-w-0 flex-1">
          <h3 className="font-display text-2xl font-semibold text-mist-50">{round.movie.title}</h3>
          <p className="text-sm text-mist-400">What year did it come out?</p>

          <div className="mt-6 text-center">
            <div className={`font-display text-6xl font-bold tabular-nums ${locked ? "text-mist-400" : "text-amber-glow-300"}`}>{guess}</div>
          </div>

          <div className="relative mt-4 pb-6">
            <input
              type="range"
              min={MIN_YEAR}
              max={MAX_YEAR}
              value={guess}
              disabled={locked}
              onChange={(e) => setGuess(Number(e.target.value))}
              aria-label="Release year"
              className="w-full accent-amber-glow-400 disabled:opacity-60"
            />
            {locked && (
              <span
                className="absolute top-0 -ml-2 h-4 w-4 animate-pop rounded-full bg-emerald-400 ring-4 ring-emerald-400/30"
                style={{ left: `${pct(round.movie.year)}%` }}
                title={`Actual: ${round.movie.year}`}
              />
            )}
            <div className="mt-1 flex justify-between text-[11px] text-mist-500">
              <span>{MIN_YEAR}</span>
              <span>{MAX_YEAR}</span>
            </div>
          </div>
          <div className="flex items-center justify-center gap-2">
            {[-5, -1, 1, 5].map((d) => (
              <button
                key={d}
                disabled={locked}
                onClick={() => setGuess((g) => Math.min(MAX_YEAR, Math.max(MIN_YEAR, g + d)))}
                className="rounded-lg border border-white/10 px-2.5 py-1 text-xs text-mist-300 transition hover:border-white/25 active:scale-95 disabled:opacity-40"
              >
                {d > 0 ? `+${d}` : d}
              </button>
            ))}
          </div>

          {!locked ? (
            <button
              onClick={lockIn}
              className="mt-5 w-full rounded-2xl bg-amber-glow-400 py-3 font-display text-lg font-semibold text-night-950 transition hover:bg-amber-glow-300 active:scale-[0.98]"
            >
              Lock in {guess}
            </button>
          ) : (
            <div className="mt-5 animate-rise rounded-2xl border border-white/10 bg-night-850 p-4 text-center">
              <p className="text-sm text-mist-400">
                It came out in <span className="font-semibold text-emerald-300">{round.movie.year}</span>
                {last.diff === 0 ? " · Bullseye! 🎯" : ` · ${last.diff} year${last.diff === 1 ? "" : "s"} off`}
              </p>
              <p className="mt-1 font-display text-3xl font-bold tabular-nums text-amber-glow-300">+{shownPoints.toLocaleString("en-US")}</p>
              {!done && (
                <button
                  onClick={nextRound}
                  className="mt-3 rounded-xl bg-night-700 px-5 py-2 text-sm font-semibold text-mist-50 transition hover:bg-night-600 active:scale-95"
                >
                  Next poster →
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="mt-5 flex justify-center gap-1.5" aria-hidden="true">
        {rounds.map((_, k) => (
          <span key={k} className={`h-1.5 w-8 rounded-full ${k < scores.length ? "bg-amber-glow-400" : k === i ? "bg-mist-300" : "bg-night-600"}`} />
        ))}
      </div>
    </div>
  );
}
