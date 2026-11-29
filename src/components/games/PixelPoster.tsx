"use client";

/* eslint-disable @next/next/no-img-element -- TMDB posters */

import { useEffect, useRef, useState } from "react";
import type { PixelPosterPuzzle } from "@/lib/daily";
import { SearchBox } from "../SearchBox";
import { AnswerCard, isCorrect, type GameResult } from "./shared";

/** Blocks across at each level; the last level is the full poster. */
const LEVELS = [6, 10, 16, 26, 44, 0];
const POINTS = [1000, 800, 600, 400, 250, 100];
const STEP_MS = 5000;
/** Extra time on the sharp poster before it counts as a miss. */
const FINAL_MS = 15000;

export function PixelPoster({ puzzle, onDone }: { puzzle: PixelPosterPuzzle; onDone: (r: GameResult) => void }) {
  const [level, setLevel] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [end, setEnd] = useState<{ solved: boolean; level: number } | null>(null);
  const [wrong, setWrong] = useState<string[]>([]);
  const [tick, setTick] = useState(0); // restarts the countdown bar
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  // Load the poster once. (Drawing a cross-origin image is fine; we never read pixels back.)
  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setLoaded(true);
    };
    img.src = puzzle.poster;
  }, [puzzle.poster]);

  // Draw the current level: render tiny, let CSS scale it up with crisp pixels.
  useEffect(() => {
    const img = imgRef.current;
    const canvas = canvasRef.current;
    if (!img || !canvas || !loaded) return;
    const cols = LEVELS[level] || 0;
    if (!cols) return;
    const rows = Math.max(1, Math.round((cols * img.height) / img.width));
    canvas.width = cols;
    canvas.height = rows;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(img, 0, 0, cols, rows);
  }, [level, loaded]);

  function finish(solved: boolean, lvl: number) {
    setEnd({ solved, level: lvl });
    setLevel(LEVELS.length - 1);
    const pts = solved ? POINTS[lvl] : 0;
    onDone({
      label: solved ? `${pts.toLocaleString("en-US")} / 1,000 · level ${lvl + 1}/${LEVELS.length}` : "missed · 0 / 1,000",
      ratio: pts / 1000,
      squares: LEVELS.map((_, k) => (solved && k === lvl ? "🟩" : k < lvl || (!solved && k <= lvl) ? "⬛" : "⬜")).join(""),
    });
  }

  // Sharpen on a timer; on the last level, run out the clock.
  useEffect(() => {
    if (!loaded || end) return;
    const last = level === LEVELS.length - 1;
    const t = setTimeout(() => (last ? finish(false, level) : setLevel((l) => l + 1)), last ? FINAL_MS : STEP_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level, loaded, end, tick]);

  const full = LEVELS[level] === 0;
  const duration = level === LEVELS.length - 1 ? FINAL_MS : STEP_MS;

  return (
    <div>
      <div className="flex items-center justify-between text-sm text-mist-400">
        <span>
          Sharpness <span className="font-semibold text-mist-100">{level + 1}</span> / {LEVELS.length}
        </span>
        <span>
          Worth <span className="font-semibold tabular-nums text-amber-glow-300">{end ? (end.solved ? POINTS[end.level] : 0) : POINTS[level]}</span> pts
        </span>
      </div>

      <div className="mx-auto mt-4 w-56 sm:w-64">
        <div className="relative aspect-[2/3] overflow-hidden rounded-2xl bg-night-800 shadow-xl shadow-black/50 ring-1 ring-white/10">
          {!loaded && <div className="absolute inset-0 animate-pulse bg-night-700" />}
          {full ? (
            <img src={puzzle.poster} alt="" className="h-full w-full animate-fade-in object-cover" />
          ) : (
            <canvas
              ref={canvasRef}
              aria-label="Pixelated movie poster"
              className="h-full w-full transition-opacity duration-300"
              style={{ imageRendering: "pixelated" }}
            />
          )}
        </div>
        {!end && loaded && (
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-night-700">
            <div key={`${level}-${tick}`} className="h-full rounded-full bg-amber-glow-400" style={{ animation: `drain ${duration}ms linear forwards` }} />
          </div>
        )}
      </div>

      {!end ? (
        <div className="mt-5">
          <SearchBox
            onPick={(m) => {
              if (isCorrect(m, puzzle.answer)) return finish(true, level);
              setWrong((w) => [...w, m.title]);
              if (level < LEVELS.length - 1) {
                setLevel((l) => l + 1);
                setTick((t) => t + 1);
              } else finish(false, level);
            }}
            inPack={[]}
            full={false}
            size="md"
            placeholder="Name that poster…"
          />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {wrong.map((w, k) => (
                <span key={k} className="rounded-full bg-red-500/10 px-2.5 py-0.5 text-xs text-red-300 line-through ring-1 ring-red-400/25">
                  {w}
                </span>
              ))}
            </div>
            <button
              onClick={() => finish(false, level)}
              className="rounded-xl border border-white/10 px-3.5 py-2 text-sm text-mist-300 transition hover:border-white/25 active:scale-95"
            >
              Give up
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-5">
          <AnswerCard
            movie={puzzle.answer}
            solved={end.solved}
            line={end.solved ? `Spotted at sharpness ${end.level + 1}! +${POINTS[end.level]}` : "The poster was…"}
          />
        </div>
      )}
    </div>
  );
}
