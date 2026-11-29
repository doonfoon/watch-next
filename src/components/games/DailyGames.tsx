"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { DailyPuzzle } from "@/lib/daily";
import { PawPrint, WolfHead } from "../art";
import { CrownGlyph, MoonGlyph } from "../glyphs";
import { CheckIcon } from "../icons";
import { CastReveal } from "./CastReveal";
import { DoubleFeature } from "./DoubleFeature";
import { PixelPoster } from "./PixelPoster";
import { YearDart } from "./YearDart";
import { GAMES, Marks, useCountUp, type GameId, type GameResult } from "./shared";

type Results = Partial<Record<GameId, GameResult>>;
const storeKey = (date: string) => `wolfpack:daily:${date}`;

function load(date: string): Results {
  try {
    return JSON.parse(localStorage.getItem(storeKey(date)) || "{}") as Results;
  } catch {
    return {};
  }
}
function save(date: string, r: Results) {
  try {
    localStorage.setItem(storeKey(date), JSON.stringify(r));
  } catch {
    /* private mode: progress just won't survive a reload */
  }
}

/** Time until the next puzzle (UTC midnight), as "5h 12m 03s". */
function useCountdown() {
  const [left, setLeft] = useState("");
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
      const s = Math.max(0, Math.floor((next - now.getTime()) / 1000));
      setLeft(`${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}m ${String(s % 60).padStart(2, "0")}s`);
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);
  return left;
}

/** 0–100: the average of the four games. */
export const packScore = (results: Results) => Math.round((GAMES.reduce((a, g) => a + (results[g.id]?.ratio ?? 0), 0) / GAMES.length) * 100);

const rank = (score: number) =>
  score >= 85
    ? { title: "Alpha wolf", Icon: CrownGlyph }
    : score >= 65
      ? { title: "Pack hunter", Icon: WolfHead }
      : score >= 40
        ? { title: "Lone wolf", Icon: MoonGlyph }
        : { title: "Pup", Icon: PawPrint };

export function shareText(p: { number: number }, results: Results): string {
  const score = packScore(results);
  const lines = GAMES.map((g) => {
    const r = results[g.id];
    return `${g.name}: ${r ? r.label : "skipped"}`;
  });
  return [`Wolfpack Daily #${p.number} · ${score}/100 · ${rank(score).title}`, "", ...lines, "", "wolfpackpicks.vercel.app/games"].join("\n");
}

function ScoreRing({ score }: { score: number }) {
  const shown = useCountUp(score, 1200, 0);
  const r = 52;
  const c = 2 * Math.PI * r;
  const { title, Icon } = rank(score);
  return (
    <div className="flex items-center gap-5">
      <div className="relative h-32 w-32 flex-none">
        <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
          <circle cx="60" cy="60" r={r} fill="none" stroke="rgb(255 255 255 / 0.08)" strokeWidth="10" />
          <circle
            cx="60"
            cy="60"
            r={r}
            fill="none"
            stroke="url(#ring)"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - shown / 100)}
          />
          <defs>
            <linearGradient id="ring" x1="0" x2="1" y1="0" y2="1">
              <stop offset="0" stopColor="#ffd27a" />
              <stop offset="1" stopColor="#f5a524" />
            </linearGradient>
          </defs>
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-display text-4xl font-bold tabular-nums text-mist-50">{shown}</span>
          <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-mist-500">of 100</span>
        </div>
      </div>
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-mist-500">Today you&apos;re a</p>
        <p className="flex animate-rise items-center gap-2 font-display text-3xl font-bold text-amber-glow-300" style={{ animationDelay: "700ms" }}>
          <Icon className="h-8 w-8 flex-none" /> {title}
        </p>
      </div>
    </div>
  );
}

export default function DailyGames() {
  const [puzzle, setPuzzle] = useState<DailyPuzzle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<Results>({});
  const [started, setStarted] = useState(false);
  /** The game on screen. Stays put after it finishes until "Next game" is pressed. */
  const [current, setCurrent] = useState<number>(0);
  const [toast, setToast] = useState<string | null>(null);
  const countdown = useCountdown();

  useEffect(() => {
    let alive = true;
    fetch("/api/daily")
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(body.error || "Couldn't load today's games.");
        return body as DailyPuzzle;
      })
      .then((p) => {
        if (!alive) return;
        const saved = load(p.date);
        const firstOpen = GAMES.findIndex((g) => !saved[g.id]);
        setPuzzle(p);
        setResults(saved);
        setCurrent(firstOpen === -1 ? GAMES.length : firstOpen);
        setStarted(Object.keys(saved).length > 0);
      })
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  function record(id: GameId, r: GameResult) {
    if (!puzzle) return;
    setResults((prev) => {
      const next = { ...prev, [id]: r };
      save(puzzle.date, next);
      return next;
    });
  }

  async function share() {
    if (!puzzle) return;
    const text = shareText(puzzle, results);
    try {
      if (navigator.share && /Mobi|Android|iPhone/i.test(navigator.userAgent)) {
        await navigator.share({ text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setToast("Score copied. Paste it to your pack!");
    } catch (e) {
      if ((e as Error).name !== "AbortError") setToast("Couldn't copy. Try again.");
    }
  }

  const game = GAMES[current];
  const finishedCurrent = game ? Boolean(results[game.id]) : false;
  const allDone = puzzle !== null && GAMES.every((g) => results[g.id]);

  return (
    <div className="relative min-h-screen pb-20">
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-80 bg-[radial-gradient(ellipse_at_top,rgb(255_189_74/0.12),transparent_70%)]" />
      <div className="mx-auto max-w-2xl px-4 sm:px-6">
        <header className="flex items-center justify-between py-5">
          <Link href="/" className="flex items-center gap-2.5" aria-label="Wolfpack Picks home">
            <WolfHead className="h-9 w-9" />
            <span className="font-display text-lg font-bold tracking-tight text-mist-50">
              Wolfpack <span className="text-amber-glow-400">Picks</span>
            </span>
          </Link>
          <Link href="/" className="text-sm text-mist-400 transition hover:text-mist-50">
            Find a movie →
          </Link>
        </header>

        {/* Progress pips */}
        {puzzle && started && (
          <ol className="mb-6 grid grid-cols-4 gap-2" aria-label="Today's games">
            {GAMES.map((g, k) => {
              const done = Boolean(results[g.id]);
              const active = k === current;
              return (
                <li
                  key={g.id}
                  className={`rounded-xl border px-2 py-2 text-center text-xs transition ${
                    active
                      ? "border-amber-glow-400/60 bg-amber-glow-400/10 text-mist-50"
                      : done
                        ? "border-emerald-400/30 bg-emerald-400/5 text-mist-300"
                        : "border-white/10 text-mist-500"
                  }`}
                >
                  <div className="flex justify-center">
                    {done && !active ? <CheckIcon className="h-5 w-5 text-emerald-300" /> : <g.Icon className="h-5 w-5" />}
                  </div>
                  <div className="mt-1 hidden truncate sm:block">{g.name}</div>
                </li>
              );
            })}
          </ol>
        )}

        {error && (
          <div className="mt-10 rounded-2xl border border-red-400/30 bg-red-500/10 p-6 text-center">
            <p className="text-red-200">{error}</p>
            <button onClick={() => location.reload()} className="mt-3 rounded-xl bg-night-700 px-4 py-2 text-sm text-mist-50">
              Try again
            </button>
          </div>
        )}

        {!puzzle && !error && (
          <div className="mt-16 flex flex-col items-center gap-3 text-mist-400">
            <WolfHead className="h-14 w-14 animate-pulse" />
            Setting up today&apos;s games…
          </div>
        )}

        {/* Intro */}
        {puzzle && !started && (
          <section className="animate-rise pt-4 sm:pt-10">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-amber-glow-400">Wolfpack Daily #{puzzle.number}</p>
            <h1 className="mt-3 font-display text-4xl font-bold leading-[1.02] tracking-tight text-mist-50 sm:text-5xl">
              Four movie games. One shot a day.
            </h1>
            <p className="mt-4 text-mist-300">Same puzzles for everyone today. Play them back to back, then share your score with the pack.</p>
            <ul className="mt-6 space-y-2">
              {GAMES.map((g, k) => (
                <li
                  key={g.id}
                  className="flex animate-card-in items-start gap-3 rounded-2xl border border-white/10 bg-night-850/60 p-3.5"
                  style={{ animationDelay: `${150 + k * 90}ms` }}
                >
                  <span className="flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-night-700 text-amber-glow-300">
                    <g.Icon className="h-[22px] w-[22px]" />
                  </span>
                  <div>
                    <div className="font-display font-semibold text-mist-50">
                      <span className="text-mist-500">{k + 1}.</span> {g.name}
                    </div>
                    <div className="text-sm text-mist-400">{g.blurb}</div>
                  </div>
                </li>
              ))}
            </ul>
            <button
              onClick={() => setStarted(true)}
              className="mt-6 w-full rounded-2xl bg-amber-glow-400 py-3.5 font-display text-lg font-semibold text-night-950 shadow-lg shadow-amber-glow-400/20 transition hover:bg-amber-glow-300 active:scale-[0.98]"
            >
              Start playing
            </button>
          </section>
        )}

        {/* A game */}
        {puzzle && started && game && (
          <section key={game.id} className="animate-rise">
            <div className="mb-4">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-glow-400">
                Game {current + 1} of {GAMES.length}
              </p>
              <div className="mt-1 flex items-center gap-3">
                <span className="flex h-12 w-12 flex-none animate-pop items-center justify-center rounded-2xl bg-night-800 text-amber-glow-300 ring-1 ring-white/10">
                  <game.Icon className="h-7 w-7" />
                </span>
                <div>
                  <h2 className="font-display text-3xl font-bold leading-tight text-mist-50">{game.name}</h2>
                  <p className="text-sm text-mist-400">{game.blurb}</p>
                </div>
              </div>
            </div>
            {game.id === "cast" && <CastReveal puzzle={puzzle.castReveal} onDone={(r) => record("cast", r)} />}
            {game.id === "year" && <YearDart rounds={puzzle.yearDart} onDone={(r) => record("year", r)} />}
            {game.id === "pixel" && <PixelPoster puzzle={puzzle.pixelPoster} onDone={(r) => record("pixel", r)} />}
            {game.id === "hl" && <DoubleFeature rounds={puzzle.higherLower} onDone={(r) => record("hl", r)} />}

            {finishedCurrent && (
              <button
                onClick={() => {
                  setCurrent((c) => c + 1);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="mt-6 w-full animate-rise rounded-2xl bg-amber-glow-400 py-3.5 font-display text-lg font-semibold text-night-950 transition hover:bg-amber-glow-300 active:scale-[0.98]"
              >
                {current === GAMES.length - 1 ? "See your score →" : `Next: ${GAMES[current + 1].name} →`}
              </button>
            )}
          </section>
        )}

        {/* Summary */}
        {puzzle && started && !game && (
          <section className="animate-rise">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-amber-glow-400">Wolfpack Daily #{puzzle.number}</p>
            <h1 className="mt-2 font-display text-4xl font-bold text-mist-50">{allDone ? "That's a wrap" : "Today's score"}</h1>
            <div className="mt-6 rounded-3xl border border-amber-glow-400/20 bg-gradient-to-br from-amber-glow-400/[0.08] to-transparent p-5">
              <ScoreRing score={packScore(results)} />
            </div>
            <ul className="mt-6 space-y-2">
              {GAMES.map((g, k) => {
                const r = results[g.id];
                return (
                  <li
                    key={g.id}
                    className="animate-card-in rounded-2xl border border-white/10 bg-night-850/70 p-4"
                    style={{ animationDelay: `${300 + k * 110}ms` }}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2 font-display font-semibold text-mist-50">
                        <g.Icon className="h-5 w-5 text-amber-glow-300" /> {g.name}
                      </span>
                      <span className="text-right text-sm tabular-nums text-amber-glow-300">{r ? r.label : "not played"}</span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-night-700">
                      <div
                        className="h-full origin-left animate-[grow_0.9s_cubic-bezier(0.2,0.8,0.2,1)_both] rounded-full bg-gradient-to-r from-amber-glow-500 to-amber-glow-300"
                        style={{ width: `${Math.round((r?.ratio ?? 0) * 100)}%`, animationDelay: `${450 + k * 110}ms` }}
                      />
                    </div>
                    {r?.marks && (
                      <div className="mt-2.5">
                        <Marks marks={r.marks} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>

            <button
              onClick={share}
              className="mt-6 w-full rounded-2xl bg-amber-glow-400 py-3.5 font-display text-lg font-semibold text-night-950 shadow-lg shadow-amber-glow-400/20 transition hover:bg-amber-glow-300 active:scale-[0.98]"
            >
              Share score
            </button>
            <pre className="mt-4 whitespace-pre-wrap rounded-2xl border border-white/10 bg-night-900 p-4 font-sans text-sm text-mist-300">
              {shareText(puzzle, results)}
            </pre>
            <p className="mt-6 text-center text-sm text-mist-400">
              Next games in <span className="font-semibold tabular-nums text-mist-100">{countdown}</span>
            </p>
            <div className="mt-4 text-center">
              <Link href="/" className="text-sm font-semibold text-amber-glow-300 hover:text-amber-glow-200">
                Now find tonight&apos;s movie →
              </Link>
            </div>
          </section>
        )}
      </div>

      {toast && (
        <div role="status" className="fixed inset-x-0 bottom-6 z-50 mx-auto w-fit animate-rise rounded-full bg-mist-50 px-4 py-2 text-sm font-semibold text-night-950 shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
