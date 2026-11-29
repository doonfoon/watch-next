"use client";

/* eslint-disable @next/next/no-img-element -- TMDB posters */

import { useState } from "react";
import type { HigherLowerRound, HlCategory } from "@/lib/daily";
import type { GameResult } from "./shared";

const QUESTION: Record<HlCategory, string> = {
  rating: "Which has the higher TMDB rating?",
  year: "Which came out first?",
  runtime: "Which is longer?",
  revenue: "Which made more at the box office?",
};

function format(c: HlCategory, v: number): string {
  if (c === "rating") return `★ ${v.toFixed(1)}`;
  if (c === "year") return String(v);
  if (c === "runtime") return `${Math.floor(v / 60)}h ${String(v % 60).padStart(2, "0")}m`;
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  return `$${Math.round(v / 1e6)}M`;
}

/** The winner of a round: for "came out first" the smaller value wins. */
const winner = (r: HigherLowerRound) => {
  const aWins = r.category === "year" ? r.a.value < r.b.value : r.a.value > r.b.value;
  return aWins ? "a" : "b";
};

export function HigherLower({ rounds, onDone }: { rounds: HigherLowerRound[]; onDone: (r: GameResult) => void }) {
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<"a" | "b" | null>(null);
  const [streak, setStreak] = useState(0);
  const [over, setOver] = useState(false);
  const round = rounds[i];

  function choose(side: "a" | "b") {
    if (picked || over) return;
    setPicked(side);
    const right = side === winner(round);
    const nextStreak = right ? streak + 1 : streak;
    setStreak(nextStreak);
    const finished = !right || i === rounds.length - 1;
    setTimeout(() => {
      if (finished) {
        setOver(true);
        const fire = nextStreak >= rounds.length ? "🏆" : nextStreak >= 5 ? "🔥" : nextStreak >= 3 ? "✨" : "💀";
        onDone({
          label: `${nextStreak}/${rounds.length} ${fire}`,
          ratio: nextStreak / rounds.length,
          squares: Array.from({ length: rounds.length }, (_, k) => (k < nextStreak ? "🟩" : k === nextStreak && !right ? "🟥" : "⬜")).join(""),
        });
      } else {
        setI((x) => x + 1);
        setPicked(null);
      }
    }, 1300);
  }

  if (!round) return null;
  const win = winner(round);

  return (
    <div>
      <div className="flex items-center justify-between text-sm text-mist-400">
        <span>
          Round <span className="font-semibold text-mist-100">{i + 1}</span> of {rounds.length}
        </span>
        <span>
          Streak <span className="font-semibold tabular-nums text-amber-glow-300">{streak}</span> {streak >= 3 ? "🔥" : ""}
        </span>
      </div>

      <h3 key={i} className="mt-4 animate-fade-in text-center font-display text-2xl font-semibold text-mist-50">
        {QUESTION[round.category]}
      </h3>

      <div key={`pair-${i}`} className="mt-5 grid animate-card-in grid-cols-2 gap-3 sm:gap-5">
        {(["a", "b"] as const).map((side) => {
          const m = round[side];
          const reveal = picked !== null;
          const isWinner = reveal && side === win;
          const isPick = picked === side;
          return (
            <button
              key={side}
              onClick={() => choose(side)}
              disabled={reveal || over}
              className={`group relative overflow-hidden rounded-2xl text-left ring-2 transition ${
                !reveal
                  ? "ring-white/10 hover:-translate-y-1 hover:ring-amber-glow-400/60 active:scale-[0.98]"
                  : isWinner
                    ? "ring-emerald-400"
                    : isPick
                      ? "ring-red-400"
                      : "opacity-60 ring-white/5"
              }`}
            >
              <div className="relative aspect-[2/3] bg-night-800">
                {m.poster && <img src={m.poster} alt="" className="h-full w-full object-cover" />}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-night-950 via-night-950/85 to-transparent p-3 pt-12">
                  <div className="line-clamp-2 font-display text-sm font-semibold leading-tight text-mist-50 sm:text-base">{m.title}</div>
                  {round.category !== "year" && <div className="text-xs text-mist-400">{m.year}</div>}
                  {reveal && (
                    <div className={`mt-1 animate-pop font-display text-xl font-bold tabular-nums ${isWinner ? "text-emerald-300" : "text-mist-300"}`}>
                      {format(round.category, m.value)}
                    </div>
                  )}
                </div>
                {reveal && isPick && (
                  <span
                    className={`absolute right-2 top-2 flex h-8 w-8 animate-pop items-center justify-center rounded-full text-lg font-bold ${
                      isWinner ? "bg-emerald-400 text-night-950" : "bg-red-400 text-night-950"
                    }`}
                  >
                    {isWinner ? "✓" : "✕"}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {over && (
        <p className="mt-5 animate-rise text-center font-display text-2xl font-semibold text-mist-50">
          {streak === rounds.length ? "Perfect run! 🏆" : `Streak over: ${streak} in a row`}
        </p>
      )}
    </div>
  );
}
