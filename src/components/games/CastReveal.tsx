"use client";

/* eslint-disable @next/next/no-img-element -- TMDB profile photos */

import { useState } from "react";
import type { CastRevealPuzzle } from "@/lib/daily";
import { SearchBox } from "../SearchBox";
import { AnswerCard, isCorrect, type GameResult } from "./shared";

/** Actors appear least famous first; every wrong guess or "next actor" reveals one more. */
export function CastReveal({ puzzle, onDone }: { puzzle: CastRevealPuzzle; onDone: (r: GameResult) => void }) {
  const total = puzzle.cast.length;
  const [revealed, setRevealed] = useState(1);
  const [wrong, setWrong] = useState<string[]>([]);
  const [shake, setShake] = useState(0);
  const [end, setEnd] = useState<{ solved: boolean; at: number } | null>(null);

  function finish(solved: boolean, at: number) {
    setEnd({ solved, at });
    setRevealed(total);
    const squares = Array.from({ length: total }, (_, i) => (solved && i === at - 1 ? "🟩" : i < at - (solved ? 1 : 0) ? "⬛" : "⬜")).join("");
    onDone({
      label: solved ? `got it at actor ${at}/${total}` : `missed (${total}/${total})`,
      ratio: solved ? (total - at + 1) / total : 0,
      squares,
    });
  }

  function revealNext() {
    if (end) return;
    if (revealed >= total) finish(false, total);
    else setRevealed((r) => r + 1);
  }

  return (
    <div>
      <p className="text-sm text-mist-400">
        Actor <span className="font-semibold text-mist-100">{Math.min(revealed, total)}</span> of {total} revealed. Fewer
        actors means a better score.
      </p>

      <ol className="mt-4 grid grid-cols-4 gap-2 sm:gap-3">
        {puzzle.cast.map((c, i) => {
          const shown = i < revealed;
          const isNew = shown && i === revealed - 1 && !end;
          return (
            <li key={i} className={`${isNew ? "animate-flip-in" : ""}`}>
              <div
                className={`relative aspect-[3/4] overflow-hidden rounded-xl ring-1 ${
                  shown ? "bg-night-700 ring-white/10" : "bg-night-850 ring-white/[0.04]"
                }`}
              >
                {shown ? (
                  c.photo ? (
                    <img src={c.photo} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full items-center justify-center text-3xl text-mist-500">👤</div>
                  )
                ) : (
                  <div className="flex h-full items-center justify-center font-display text-2xl text-night-600">{i + 1}</div>
                )}
                {shown && (
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-night-950 via-night-950/80 to-transparent p-1.5 pt-6">
                    <div className="line-clamp-2 text-[11px] font-semibold leading-tight text-mist-50 sm:text-xs">{c.name}</div>
                    {c.character && <div className="line-clamp-1 text-[10px] text-mist-400">as {c.character}</div>}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {!end ? (
        <div className="mt-5">
          <div key={shake} className={shake ? "animate-shake" : ""}>
            <SearchBox
              onPick={(m) => {
                if (isCorrect(m, puzzle.answer)) return finish(true, revealed);
                setWrong((w) => [...w, m.title]);
                setShake((s) => s + 1);
                revealNext();
              }}
              inPack={[]}
              full={false}
              size="md"
              placeholder="Which movie is it?"
            />
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {wrong.map((w, i) => (
                <span key={i} className="rounded-full bg-red-500/10 px-2.5 py-0.5 text-xs text-red-300 line-through ring-1 ring-red-400/25">
                  {w}
                </span>
              ))}
            </div>
            <button
              onClick={revealNext}
              className="rounded-xl border border-white/10 px-3.5 py-2 text-sm text-mist-200 transition hover:border-white/25 active:scale-95"
            >
              {revealed >= total ? "Give up" : "Next actor →"}
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-5">
          <AnswerCard
            movie={puzzle.answer}
            solved={end.solved}
            line={end.solved ? `Got it at actor ${end.at} of ${total}!` : "So close. It was…"}
          />
        </div>
      )}
    </div>
  );
}
