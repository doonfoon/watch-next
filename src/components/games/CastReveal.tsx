"use client";

/* eslint-disable @next/next/no-img-element -- TMDB profile photos */

import { useState, type ComponentType, type SVGProps } from "react";
import type { CastRevealPuzzle } from "@/lib/daily";
import { PawPrint } from "../art";
import { BulbGlyph, CalendarGlyph, ClapperGlyph, DramaGlyph, FilmGlyph } from "../glyphs";
import { SearchBox } from "../SearchBox";
import { AnswerCard, ghostButton, isCorrect, Stat, WrongGuesses, type GameResult, type Mark } from "./shared";

type Hint = { Icon: ComponentType<SVGProps<SVGSVGElement>>; label: string; value: string };

function buildHints(p: CastRevealPuzzle): Hint[] {
  const h = p.hints;
  const out: Hint[] = [];
  if (h?.genres?.length) out.push({ Icon: FilmGlyph, label: "Genre", value: h.genres.join(" · ") });
  if (h?.year) out.push({ Icon: CalendarGlyph, label: "Released", value: String(h.year) });
  if (h?.director) out.push({ Icon: ClapperGlyph, label: "Directed by", value: h.director });
  if (p.cast.some((c) => c.character)) out.push({ Icon: DramaGlyph, label: "Characters", value: "Now shown under each actor" });
  return out;
}

/**
 * Actors appear least famous first. Each wrong guess (or "Next actor") reveals one more.
 * Still stuck after the whole cast? Hints: genre, year, director, then the character names.
 */
export function CastReveal({ puzzle, onDone }: { puzzle: CastRevealPuzzle; onDone: (r: GameResult) => void }) {
  const actors = puzzle.cast.length;
  const hints = buildHints(puzzle);
  const steps = actors + hints.length;
  const [step, setStep] = useState(1); // actors + hints showing
  const [wrong, setWrong] = useState<string[]>([]);
  const [shake, setShake] = useState(0);
  const [end, setEnd] = useState<{ solved: boolean; at: number } | null>(null);

  const shownActors = end ? actors : Math.min(step, actors);
  const shownHints = end ? hints.length : Math.max(0, step - actors);
  const charactersOn = end !== null || (hints.at(-1)?.label === "Characters" && shownHints === hints.length);

  function finish(solved: boolean, at: number) {
    setEnd({ solved, at });
    const usedHints = Math.max(0, at - actors);
    const seen = Math.min(at, actors);
    const marks: Mark[] = Array.from({ length: actors }, (_, i): Mark =>
      solved && usedHints === 0 && i === seen - 1 ? "hit" : i < seen ? "used" : "empty",
    );
    for (let k = 0; k < usedHints; k++) marks.push("hint");
    if (usedHints) marks.push(solved ? "hit" : "miss");
    else if (!solved) marks.push("miss");
    onDone({
      label: !solved
        ? "missed"
        : usedHints === 0
          ? `got it at actor ${at}/${actors}`
          : `all ${actors} actors + ${usedHints} hint${usedHints === 1 ? "" : "s"}`,
      ratio: solved ? (steps - at + 1) / steps : 0,
      marks,
    });
  }

  function advance() {
    if (end) return;
    if (step >= steps) finish(false, steps);
    else setStep((s) => s + 1);
  }

  const nextLabel = step < actors ? "Next actor" : step < steps ? "Get a hint" : "Give up";

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <Stat label="Actors">
          {shownActors}
          <span className="text-mist-500">/{actors}</span>
        </Stat>
        {hints.length > 0 && (
          <Stat label="Hints">
            {shownHints}
            <span className="text-mist-500">/{hints.length}</span>
          </Stat>
        )}
        <Stat label="Guesses" accent>
          {wrong.length}
        </Stat>
      </div>

      <ol className="mt-4 grid grid-cols-4 gap-2 sm:gap-3">
        {puzzle.cast.map((c, i) => {
          const shown = i < shownActors;
          const isNew = shown && i === shownActors - 1 && !end && step <= actors;
          const upNext = !shown && i === shownActors && !end;
          return (
            <li key={i} className={isNew ? "animate-flip-in" : ""} style={{ perspective: 600 }}>
              <div
                className={`relative aspect-[3/4] overflow-hidden rounded-xl ring-1 transition duration-300 ${
                  shown
                    ? isNew
                      ? "bg-night-700 shadow-lg shadow-amber-glow-400/10 ring-amber-glow-400/50"
                      : "bg-night-700 ring-white/10"
                    : upNext
                      ? "bg-night-850 ring-amber-glow-400/25"
                      : "bg-night-850 ring-white/[0.04]"
                }`}
              >
                {shown ? (
                  <>
                    {c.photo ? (
                      <img src={c.photo} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full items-center justify-center bg-gradient-to-b from-night-600 to-night-800 font-display text-2xl font-semibold text-mist-300">
                        {c.name
                          .split(" ")
                          .map((w) => w[0])
                          .slice(0, 2)
                          .join("")}
                      </div>
                    )}
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-night-950 via-night-950/80 to-transparent p-1.5 pt-8">
                      <div className="line-clamp-2 text-[11px] font-semibold leading-tight text-mist-50 sm:text-xs">{c.name}</div>
                      {charactersOn && c.character && (
                        <div className="line-clamp-1 animate-fade-in text-[10px] text-amber-glow-200/80">as {c.character}</div>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="flex h-full flex-col items-center justify-center gap-1 bg-[radial-gradient(circle_at_50%_35%,rgb(255_255_255/0.04),transparent_70%)]">
                    <PawPrint className={`h-6 w-6 ${upNext ? "animate-float text-amber-glow-400/40" : "text-white/[0.06]"}`} />
                    <span className={`font-display text-sm ${upNext ? "text-mist-400" : "text-night-600"}`}>{i + 1}</span>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {shownHints > 0 && (
        <ul className="mt-4 grid gap-2 sm:grid-cols-2">
          {hints.slice(0, shownHints).map((h, k) => (
            <li
              key={h.label}
              className={`flex items-center gap-3 rounded-xl border border-amber-glow-400/20 bg-amber-glow-400/[0.06] px-3 py-2 ${
                k === shownHints - 1 && !end ? "animate-rise" : ""
              }`}
            >
              <span className="flex h-8 w-8 flex-none items-center justify-center rounded-lg bg-amber-glow-400/10 text-amber-glow-300">
                <h.Icon className="h-[18px] w-[18px]" />
              </span>
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-amber-glow-300/80">{h.label}</div>
                <div className="truncate text-sm font-medium text-mist-50">{h.value}</div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {!end ? (
        <div className="mt-5">
          <div key={shake} className={shake ? "animate-shake" : ""}>
            <SearchBox
              onPick={(m) => {
                if (isCorrect(m, puzzle.answer)) return finish(true, step);
                setWrong((w) => [...w, m.title]);
                setShake((s) => s + 1);
                advance();
              }}
              inPack={[]}
              full={false}
              size="md"
              placeholder="Which movie is it?"
            />
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <WrongGuesses titles={wrong} />
            <button onClick={advance} className={`${ghostButton} ml-auto inline-flex items-center gap-1.5`}>
              {step >= actors && step < steps && <BulbGlyph className="h-4 w-4 text-amber-glow-300" />}
              {nextLabel}
              {step < actors && <span aria-hidden="true">→</span>}
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-5">
          <AnswerCard
            movie={puzzle.answer}
            solved={end.solved}
            line={
              !end.solved
                ? "Tough one. It was…"
                : end.at <= actors
                  ? end.at === 1
                    ? "First actor. Legendary."
                    : `Got it at actor ${end.at} of ${actors}!`
                  : `Got it with ${end.at - actors} hint${end.at - actors === 1 ? "" : "s"}!`
            }
          />
        </div>
      )}
    </div>
  );
}
