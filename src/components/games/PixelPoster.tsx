"use client";

/* eslint-disable @next/next/no-img-element -- TMDB posters */

import { useEffect, useRef, useState } from "react";
import type { PixelPosterPuzzle } from "@/lib/daily";
import { FocusGlyph } from "../glyphs";
import { SearchBox } from "../SearchBox";
import { AnswerCard, ghostButton, isCorrect, Stat, useCountUp, WrongGuesses, type GameResult, type Mark } from "./shared";

/** Blocks across at each guess; 0 is the full, sharp poster (last chance). */
const LEVELS = [5, 8, 12, 18, 28, 44, 0];
const POINTS = [1000, 850, 700, 550, 400, 250, 100];
const LAST = LEVELS.length - 1;

/** No clock: the poster only sharpens when you guess wrong or ask for a sharper look. */
export function PixelPoster({ puzzle, onDone }: { puzzle: PixelPosterPuzzle; onDone: (r: GameResult) => void }) {
  const [level, setLevel] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [end, setEnd] = useState<{ solved: boolean; level: number } | null>(null);
  const [wrong, setWrong] = useState<string[]>([]);
  const [shake, setShake] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const worth = useCountUp(end ? (end.solved ? POINTS[end.level] : 0) : POINTS[level]);

  // Load once. Drawing a cross-origin image is fine: we never read pixels back.
  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setLoaded(true);
    };
    img.src = puzzle.poster;
  }, [puzzle.poster]);

  // Draw tiny; CSS scales it up with crisp blocks. Smoothing on the way down averages each block's colour.
  useEffect(() => {
    const img = imgRef.current;
    const canvas = canvasRef.current;
    const cols = LEVELS[level];
    if (!img || !canvas || !loaded || !cols) return;
    canvas.width = cols;
    canvas.height = Math.max(1, Math.round((cols * img.height) / img.width));
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  }, [level, loaded]);

  function finish(solved: boolean, lvl: number) {
    setEnd({ solved, level: lvl });
    setLevel(LAST);
    const pts = solved ? POINTS[lvl] : 0;
    onDone({
      label: solved ? `${pts.toLocaleString("en-US")} / 1,000` : "missed · 0 / 1,000",
      ratio: pts / 1000,
      marks: LEVELS.map((_, k): Mark => (solved && k === lvl ? "hit" : !solved && k === lvl ? "miss" : k < lvl ? "used" : "empty")),
    });
  }

  function sharpen() {
    if (end) return;
    if (level >= LAST) finish(false, level);
    else setLevel((l) => l + 1);
  }

  const full = LEVELS[level] === 0 || end !== null;

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <Stat label="Guess">
          {Math.min(level + 1, LEVELS.length)}
          <span className="text-mist-500">/{LEVELS.length}</span>
        </Stat>
        <Stat label="Worth" accent>
          {worth.toLocaleString("en-US")}
        </Stat>
      </div>

      <div className="mx-auto mt-5 w-56 sm:w-64">
        <div className="relative aspect-[2/3] overflow-hidden rounded-2xl bg-night-800 shadow-2xl shadow-black/60 ring-1 ring-white/10">
          {!loaded && <div className="absolute inset-0 animate-pulse bg-night-700" />}
          {full ? (
            <img key="full" src={puzzle.poster} alt="" className="h-full w-full animate-sharpen object-cover" />
          ) : (
            <canvas
              key={level}
              ref={canvasRef}
              aria-label={`Pixelated movie poster, guess ${level + 1} of ${LEVELS.length}`}
              className={`h-full w-full ${level > 0 ? "animate-sharpen" : "animate-fade-in"}`}
              style={{ imageRendering: "pixelated" }}
            />
          )}
          {/* soft vignette so the blocks feel like a screen */}
          <div className="pointer-events-none absolute inset-0 rounded-2xl shadow-[inset_0_0_40px_rgb(0_0_0/0.45)]" />
        </div>

        {/* sharpness pips */}
        <div className="mt-3 flex justify-center gap-1.5" aria-hidden="true">
          {LEVELS.map((_, k) => (
            <span
              key={k}
              className={`h-1.5 rounded-full transition-all duration-300 ${
                end && end.solved && k === end.level
                  ? "w-6 bg-emerald-400"
                  : k === level && !end
                    ? "w-6 bg-amber-glow-400"
                    : k < level || (end && k <= end.level)
                      ? "w-3 bg-mist-500/60"
                      : "w-3 bg-night-600"
              }`}
            />
          ))}
        </div>
      </div>

      {!end ? (
        <div className="mt-5">
          <div key={shake} className={shake ? "animate-shake" : ""}>
            <SearchBox
              onPick={(m) => {
                if (isCorrect(m, puzzle.answer)) return finish(true, level);
                setWrong((w) => [...w, m.title]);
                setShake((s) => s + 1);
                sharpen();
              }}
              inPack={[]}
              full={false}
              size="md"
              placeholder={level === LAST ? "Last chance: name that poster…" : "Name that poster…"}
            />
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <WrongGuesses titles={wrong} />
            <button onClick={sharpen} className={`${ghostButton} ml-auto inline-flex items-center gap-1.5`}>
              {level < LAST && <FocusGlyph className="h-4 w-4 text-amber-glow-300" />}
              {level < LAST ? "Sharpen it" : "Give up"}
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-5">
          <AnswerCard
            movie={puzzle.answer}
            solved={end.solved}
            line={
              end.solved
                ? end.level === 0
                  ? `From ${LEVELS[0]} blocks? Sharp eyes. +${POINTS[0].toLocaleString("en-US")}`
                  : `Spotted on guess ${end.level + 1}! +${POINTS[end.level]}`
                : "The poster was…"
            }
          />
        </div>
      )}
    </div>
  );
}
