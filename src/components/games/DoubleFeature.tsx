"use client";

/* eslint-disable @next/next/no-img-element -- TMDB posters */

import { useState, type ComponentType, type SVGProps } from "react";
import type { HigherLowerRound, HlCategory } from "@/lib/daily";
import { CalendarGlyph, FlameGlyph, StarGlyph, TicketGlyph, TimerGlyph } from "../glyphs";
import { CheckIcon, XIcon } from "../icons";
import { Stat, useCountUp, type GameResult, type Mark } from "./shared";

const QUESTION: Record<HlCategory, { q: string; Icon: ComponentType<SVGProps<SVGSVGElement>> }> = {
  rating: { q: "Which is rated higher?", Icon: StarGlyph },
  year: { q: "Which came out first?", Icon: CalendarGlyph },
  runtime: { q: "Which is longer?", Icon: TimerGlyph },
  revenue: { q: "Which made more at the box office?", Icon: TicketGlyph },
};

function format(c: HlCategory, v: number): string {
  if (c === "rating") return (v / 10).toFixed(1);
  if (c === "year") return String(v);
  if (c === "runtime") return `${Math.floor(v / 60)}h ${String(v % 60).padStart(2, "0")}m`;
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  return `$${Math.round(v / 1e6)}M`;
}
/** Count-up works on integers, so ratings animate in tenths. */
const scaled = (c: HlCategory, v: number) => (c === "rating" ? Math.round(v * 10) : v);

/** The winner of a round: for "came out first" the smaller value wins. */
const winner = (r: HigherLowerRound) => {
  const aWins = r.category === "year" ? r.a.value < r.b.value : r.a.value > r.b.value;
  return aWins ? "a" : "b";
};

/** The revealed number ticks up from zero (years just appear). */
function Value({ c, v, win }: { c: HlCategory; v: number; win: boolean }) {
  const target = scaled(c, v);
  const n = useCountUp(target, 600, c === "year" ? target : 0);
  return (
    <div className={`mt-1 animate-pop font-display text-xl font-bold tabular-nums sm:text-2xl ${win ? "text-emerald-300" : "text-mist-300"}`}>
      <span className="inline-flex items-center gap-1">
        {c === "rating" && <StarGlyph className="h-[0.8em] w-[0.8em]" />}
        {format(c, n)}
      </span>
    </div>
  );
}

export function DoubleFeature({ rounds, onDone }: { rounds: HigherLowerRound[]; onDone: (r: GameResult) => void }) {
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<"a" | "b" | null>(null);
  const [streak, setStreak] = useState(0);
  const [over, setOver] = useState(false);
  const [lost, setLost] = useState(false);
  const round = rounds[i];

  function choose(side: "a" | "b") {
    if (picked || over) return;
    setPicked(side);
    const right = side === winner(round);
    const nextStreak = right ? streak + 1 : streak;
    setStreak(nextStreak);
    if (!right) setLost(true);
    const finished = !right || i === rounds.length - 1;
    setTimeout(
      () => {
        if (finished) {
          setOver(true);
          onDone({
            label: nextStreak === rounds.length ? `${nextStreak}/${rounds.length} perfect` : `${nextStreak}/${rounds.length}`,
            ratio: nextStreak / rounds.length,
            marks: Array.from({ length: rounds.length }, (_, k): Mark => (k < nextStreak ? "hit" : k === nextStreak && !right ? "miss" : "empty")),
          });
        } else {
          setI((x) => x + 1);
          setPicked(null);
        }
      },
      right ? 1400 : 900,
    );
  }

  if (!round) return null;
  const win = winner(round);
  const q = QUESTION[round.category];

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <Stat label="Round">
          {i + 1}
          <span className="text-mist-500">/{rounds.length}</span>
        </Stat>
        <Stat label="Streak" accent>
          <span key={streak} className="inline-flex animate-pop items-center gap-1">
            {streak}
            {streak >= 3 && <FlameGlyph className="h-4 w-4 text-amber-glow-400" />}
          </span>
        </Stat>
      </div>

      <h3 key={i} className="mt-5 flex animate-fade-in items-center justify-center gap-2 text-center font-display text-2xl font-semibold text-mist-50">
        <q.Icon className="h-6 w-6 flex-none text-amber-glow-400" /> {q.q}
      </h3>

      <div key={`pair-${i}`} className={`relative mt-5 grid grid-cols-2 gap-3 sm:gap-5 ${lost ? "animate-shake" : "animate-card-in"}`}>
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
              className={`group relative overflow-hidden rounded-2xl text-left ring-2 transition duration-300 ${
                !reveal
                  ? "ring-white/10 hover:-translate-y-1 hover:shadow-2xl hover:shadow-amber-glow-400/10 hover:ring-amber-glow-400/60 active:scale-[0.98]"
                  : isWinner
                    ? "shadow-2xl shadow-emerald-400/20 ring-emerald-400"
                    : isPick
                      ? "ring-red-400"
                      : "scale-[0.98] opacity-60 ring-white/5"
              }`}
            >
              <div className="relative aspect-[2/3] bg-night-800">
                {m.poster && <img src={m.poster} alt="" className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]" />}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-night-950 via-night-950/85 to-transparent p-3 pt-14">
                  <div className="line-clamp-2 font-display text-sm font-semibold leading-tight text-mist-50 sm:text-base">{m.title}</div>
                  {round.category !== "year" && <div className="text-xs text-mist-400">{m.year}</div>}
                  {reveal ? <Value c={round.category} v={m.value} win={isWinner} /> : <div className="mt-1 h-7 sm:h-8" />}
                </div>
                {reveal && isPick && (
                  <span
                    className={`absolute right-2 top-2 flex h-9 w-9 animate-pop items-center justify-center rounded-full text-lg font-bold shadow-lg ${
                      isWinner ? "bg-emerald-400 text-night-950" : "bg-red-400 text-night-950"
                    }`}
                  >
                    {isWinner ? <CheckIcon className="h-5 w-5" strokeWidth={2.6} /> : <XIcon className="h-5 w-5" strokeWidth={2.6} />}
                  </span>
                )}
              </div>
            </button>
          );
        })}
        <span className="pointer-events-none absolute left-1/2 top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-4 border-night-950 bg-amber-glow-400 font-display text-sm font-bold text-night-950 shadow-xl">
          VS
        </span>
      </div>

      <div className="mt-5 flex justify-center gap-1" aria-hidden="true">
        {rounds.map((_, k) => (
          <span
            key={k}
            className={`h-1.5 w-5 rounded-full transition-colors duration-300 ${
              k < streak ? "bg-emerald-400" : lost && k === streak ? "bg-red-400" : k === i ? "bg-mist-300" : "bg-night-600"
            }`}
          />
        ))}
      </div>

      {over && (
        <p className="mt-5 animate-rise text-center font-display text-2xl font-semibold text-mist-50">
          {streak === rounds.length ? "A perfect run." : streak >= 5 ? `${streak} in a row. On fire.` : `Streak over: ${streak} in a row`}
        </p>
      )}
    </div>
  );
}
