"use client";

/* eslint-disable @next/next/no-img-element -- TMDB posters are already sized by the CDN */

import { useEffect, useMemo, useRef, useState } from "react";
import { PawPrint, WolfHead } from "./art";
import { CheckIcon, EyeOffIcon, PlayIcon, ShareIcon, StarIcon, XIcon } from "./icons";
import type { Recommendation } from "./types";

// A round ends with a small shortlist: about three options is the sweet spot for choosing quickly.
const TARGET_KEEPS = 3; // end as soon as you've kept this many
const SOFT_LIMIT = 8; // …or after this many swipes if you've kept at least one
const HARD_LIMIT = 12; // …and never go past this
const SWIPE_THRESHOLD = 110;
const FLY_MS = 230;

type Phase = "swipe" | "result" | "locked";

function runtime(min: number | null) {
  if (!min) return null;
  const h = Math.floor(min / 60);
  return h ? `${h}h ${String(min % 60).padStart(2, "0")}m` : `${min}m`;
}

/** Base match score, nudged by what the viewer kept or passed so far. */
function adjusted(r: Recommendation, weights: Record<string, number>) {
  const tags = r.tags ?? [];
  if (!tags.length) return r.score;
  const sum = tags.reduce((a, t) => a + (weights[t] ?? 0), 0);
  return r.score + 10 * Math.max(-3, Math.min(3, sum / Math.sqrt(tags.length)));
}

export function SwipeHunt({
  results,
  myServices,
  onSeen,
  onDetails,
  onBrowse,
  onShare,
  imdb,
  onKeep,
  showMatch = true,
  browseLabel = "Browse all matches",
}: {
  results: Recommendation[];
  /** Called after each keep with every kept id so far (used to fetch tailored cards). */
  onKeep?: (r: Recommendation, keptIds: number[]) => void;
  /** Hide the % match badge (it means little before the viewer has kept anything). */
  showMatch?: boolean;
  browseLabel?: string;
  myServices: number[];
  /** Min IMDb rating control, shown in the swipe header when IMDb ratings are available. */
  imdb?: { value: number; options: number[]; onChange: (v: number) => void };
  onSeen: (r: Recommendation) => void;
  onDetails: (r: Recommendation) => void;
  onBrowse: () => void;
  onShare: (text: string) => void;
}) {
  const [weights, setWeights] = useState<Record<string, number>>({});
  const [kept, setKept] = useState<number[]>([]);
  const [decided, setDecided] = useState<number[]>([]); // kept + passed, in order
  const [roundStart, setRoundStart] = useState(0); // index into `decided` where this round began
  const [keptAtRoundStart, setKeptAtRoundStart] = useState(0);
  const [phase, setPhase] = useState<Phase>("swipe");
  const [pickId, setPickId] = useState<number | null>(null);
  const [dx, setDx] = useState(0);
  const [flying, setFlying] = useState<"left" | "right" | null>(null);
  const drag = useRef<{ x: number; id: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  // A new deck: bring the card and its buttons into view (matters most on phones).
  useEffect(() => {
    const t = setTimeout(() => rootRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
    return () => clearTimeout(t);
  }, []);

  const byId = useMemo(() => new Map(results.map((r) => [r.id, r])), [results]);
  const remaining = useMemo(
    () =>
      results
        .filter((r) => !decided.includes(r.id))
        .map((r) => ({ r, s: adjusted(r, weights) }))
        .sort((a, b) => b.s - a.s),
    [results, decided, weights],
  );
  const current = remaining[0]?.r;
  const next = remaining[1]?.r;
  const swipesThisRound = decided.length - roundStart;
  const keptThisRound = kept.length - keptAtRoundStart;
  const keptMovies = kept.map((id) => byId.get(id)).filter((r): r is Recommendation => Boolean(r));
  const rankedKeeps = [...keptMovies].sort((a, b) => adjusted(b, weights) - adjusted(a, weights));
  const pick = (pickId !== null ? byId.get(pickId) : undefined) ?? rankedKeeps[0];

  // End the round once there's a shortlist, when it stops paying off, or when the deck runs out.
  useEffect(() => {
    if (phase !== "swipe") return;
    const done =
      keptThisRound >= TARGET_KEEPS ||
      (swipesThisRound >= SOFT_LIMIT && keptThisRound >= 1) ||
      swipesThisRound >= HARD_LIMIT ||
      (!current && decided.length > 0);
    if (done) setPhase("result");
  }, [phase, swipesThisRound, keptThisRound, current, decided.length]);

  function decide(dir: "left" | "right") {
    if (!current || flying) return;
    const r = current;
    setFlying(dir);
    setTimeout(() => {
      setWeights((w) => {
        const out = { ...w };
        for (const t of r.tags ?? []) out[t] = (out[t] ?? 0) + (dir === "right" ? 1 : -0.7);
        return out;
      });
      if (dir === "right") {
        const next = [...kept, r.id];
        setKept(next);
        onKeep?.(r, next);
      }
      setDecided((d) => [...d, r.id]);
      setFlying(null);
      setDx(0);
    }, FLY_MS);
  }

  function newRound() {
    setRoundStart(decided.length);
    setKeptAtRoundStart(kept.length);
    setPickId(null);
    setPhase("swipe");
  }

  // Keyboard: ← pass, → keep.
  useEffect(() => {
    if (phase !== "swipe") return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input, textarea, select, [role=dialog]")) return;
      if (e.key === "ArrowLeft") decide("left");
      if (e.key === "ArrowRight") decide("right");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ---- Result: Tonight's kill ---------------------------------------------
  if (phase !== "swipe") {
    if (!pick) {
      return (
        <div className="mx-auto max-w-md animate-rise rounded-3xl border border-white/[0.07] bg-night-850/70 p-8 text-center">
          <WolfHead className="mx-auto h-14 w-14 opacity-80" />
          <h3 className="mt-3 font-display text-2xl font-semibold text-mist-50">The trail went cold</h3>
          <p className="mt-2 text-sm text-mist-400">You passed on everything this round. Want another go?</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {current && (
              <button onClick={newRound} className="rounded-xl bg-amber-glow-400 px-5 py-2.5 font-semibold text-night-950 hover:bg-amber-glow-300">
                Swipe again
              </button>
            )}
            <button onClick={onBrowse} className="rounded-xl border border-white/10 px-5 py-2.5 text-mist-200 hover:border-white/25">
              {browseLabel}
            </button>
          </div>
        </div>
      );
    }
    const locked = phase === "locked";
    const streams = pick.watch?.stream ?? [];
    return (
      <div className="mx-auto max-w-3xl animate-rise">
        <div className="relative overflow-hidden rounded-3xl border border-amber-glow-400/25 bg-gradient-to-b from-night-800 to-night-900 p-6 sm:p-8">
          <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-amber-glow-400/10 blur-3xl" />
          <div className="relative flex flex-col items-center gap-6 sm:flex-row sm:items-start">
            {pick.poster ? (
              <img
                src={pick.poster}
                alt=""
                className={`w-48 flex-none rounded-2xl shadow-2xl shadow-black/60 ring-1 ring-white/10 transition duration-500 ${
                  locked ? "ring-2 ring-amber-glow-400" : ""
                }`}
              />
            ) : (
              <div className="flex aspect-[2/3] w-48 items-center justify-center rounded-2xl bg-night-700 p-4 text-center font-display">
                {pick.title}
              </div>
            )}
            <div className="min-w-0 flex-1 text-center sm:text-left">
              <p className="flex items-center justify-center gap-2 text-sm font-semibold uppercase tracking-[0.2em] text-amber-glow-400 sm:justify-start">
                <WolfHead className="h-5 w-5" /> {locked ? "Locked in" : "Tonight's kill"}
              </p>
              <h3 className="mt-2 font-display text-3xl font-bold leading-tight text-mist-50 sm:text-4xl">{pick.title}</h3>
              <p className="mt-1 text-sm text-mist-400">
                {[pick.year, runtime(pick.runtime), pick.genres.slice(0, 3).join(", ")].filter(Boolean).join(" · ")}
              </p>
              {pick.reasons[0] && <p className="mt-3 text-sm text-mist-200">{pick.reasons[0]}</p>}
              {locked && pick.overview && <p className="mt-3 line-clamp-4 text-sm leading-relaxed text-mist-300">{pick.overview}</p>}

              {!locked ? (
                <div className="mt-6 flex flex-wrap justify-center gap-3 sm:justify-start">
                  <button
                    onClick={() => setPhase("locked")}
                    className="inline-flex items-center gap-2 rounded-2xl bg-amber-glow-400 px-6 py-3 font-display text-lg font-semibold text-night-950 shadow-lg shadow-amber-glow-500/20 transition hover:bg-amber-glow-300"
                  >
                    <CheckIcon className="h-5 w-5" /> Lock it in
                  </button>
                  {current && (
                    <button onClick={newRound} className="rounded-2xl border border-white/10 px-5 py-3 text-mist-200 transition hover:border-white/25">
                      Swipe again
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {streams.length > 0 ? (
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5 sm:justify-start">
                      <span className="text-xs text-mist-500">Stream on</span>
                      {streams.slice(0, 5).map((p) => (
                        <span
                          key={p.id}
                          className={`inline-flex items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-2.5 text-xs ring-1 ${
                            myServices.includes(p.id) ? "bg-amber-glow-400/10 text-amber-glow-200 ring-amber-glow-400/40" : "bg-white/5 text-mist-200 ring-white/10"
                          }`}
                        >
                          {p.logo ? <img src={p.logo} alt="" className="h-5 w-5 rounded-full" /> : null}
                          {p.name}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-4 text-xs text-mist-500">Not streaming in your country right now. See rent or buy options in details.</p>
                  )}
                  <div className="mt-5 flex flex-wrap justify-center gap-2 sm:justify-start">
                    {pick.trailerUrl && (
                      <a
                        href={pick.trailerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl bg-amber-glow-400 px-4 py-2.5 font-semibold text-night-950 hover:bg-amber-glow-300"
                      >
                        <PlayIcon className="h-4 w-4" /> Watch trailer
                      </a>
                    )}
                    <button
                      onClick={() =>
                        onShare(`Tonight's kill on Wolfpack Picks: ${pick.title}${pick.year ? ` (${pick.year})` : ""}`)
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 px-4 py-2.5 text-mist-200 hover:border-white/25"
                    >
                      <ShareIcon className="h-4 w-4" /> Share
                    </button>
                    <button
                      onClick={() => onDetails(pick)}
                      className="rounded-xl border border-white/10 px-4 py-2.5 text-mist-200 hover:border-white/25"
                    >
                      Details
                    </button>
                    {current && (
                      <button onClick={newRound} className="rounded-xl px-4 py-2.5 text-mist-400 hover:text-mist-100">
                        Swipe again
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {rankedKeeps.length > 1 && (
          <div className="mt-6">
            <h4 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-mist-500">
              Also kept {locked ? "" : "· tap to make it tonight's pick"}
            </h4>
            <ul className="mt-3 flex gap-3 overflow-x-auto pb-2">
              {rankedKeeps
                .filter((r) => r.id !== pick.id)
                .map((r) => (
                  <li key={r.id} className="w-24 flex-none">
                    <button
                      onClick={() => (locked ? onDetails(r) : setPickId(r.id))}
                      className="group block w-full text-left"
                    >
                      {r.poster ? (
                        <img src={r.poster} alt="" className="aspect-[2/3] w-full rounded-xl object-cover ring-1 ring-white/10 transition group-hover:ring-amber-glow-400/50" />
                      ) : (
                        <div className="aspect-[2/3] w-full rounded-xl bg-night-700" />
                      )}
                      <span className="mt-1.5 line-clamp-2 block text-xs text-mist-300">{r.title}</span>
                    </button>
                  </li>
                ))}
            </ul>
          </div>
        )}
        <p className="mt-6 text-center text-sm text-mist-500">
          <button onClick={onBrowse} className="text-mist-300 underline-offset-4 hover:underline">
            {browseLabel}
          </button>
        </p>
      </div>
    );
  }

  // ---- Swiping ----------------------------------------------------------------
  if (!current) {
    return (
      <p className="text-center text-mist-400">
        No movies left to swipe.{" "}
        <button onClick={onBrowse} className="text-mist-200 underline-offset-4 hover:underline">
          {browseLabel}
        </button>
      </p>
    );
  }

  const offset = flying ? (flying === "right" ? 640 : -640) : dx;
  const rotation = offset / 18;
  const intent = offset > 40 ? "keep" : offset < -40 ? "pass" : null;
  const streams = current.watch?.stream ?? [];

  return (
    <div ref={rootRef} className="mx-auto flex max-w-md scroll-mt-4 flex-col items-center">
      {/* Progress + IMDb bar */}
      <div className="mb-4 flex w-full items-center justify-between gap-3 text-sm text-mist-400">
        <span className="flex items-center gap-3">
          <span title={`Ends at ${TARGET_KEEPS} keeps, or after ${SOFT_LIMIT} swipes once you've kept one`}>
            Swipe <span className="font-semibold text-mist-100">{swipesThisRound + 1}</span>
          </span>
          {imdb && (
            <label className="inline-flex items-center gap-1.5 rounded-full border border-white/10 py-0.5 pl-2 pr-1 text-xs">
              <StarIcon className="h-3 w-3 text-amber-glow-400" />
              <span>IMDb</span>
              <select
                value={imdb.value}
                onChange={(e) => imdb.onChange(Number(e.target.value))}
                aria-label="Minimum IMDb rating"
                className="appearance-none bg-transparent pr-1 font-semibold text-mist-100 outline-none"
              >
                {imdb.options.map((v) => (
                  <option key={v} value={v} className="bg-night-900">
                    {v ? `${v}+` : "Any"}
                  </option>
                ))}
              </select>
            </label>
          )}
        </span>
        <span className="flex items-center gap-1.5" aria-label={`${keptThisRound} of ${TARGET_KEEPS} keeps`}>
          <span className="text-xs">Keeps</span>
          {Array.from({ length: TARGET_KEEPS }, (_, i) => (
            <PawPrint
              key={i}
              className={`h-4 w-4 transition ${i < keptThisRound ? "scale-110 text-amber-glow-400" : "text-night-600"}`}
            />
          ))}
        </span>
      </div>

      {/* Card stack */}
      <div className="relative w-full" style={{ touchAction: "pan-y" }}>
        {next && (
          <div className="absolute inset-x-4 -bottom-3 top-3 overflow-hidden rounded-3xl bg-night-800 opacity-50 ring-1 ring-white/5">
            {next.poster && <img src={next.poster} alt="" className="h-full w-full object-cover" />}
          </div>
        )}
        <div
          key={current.id}
          role="group"
          aria-label={`${current.title}. Swipe right to keep, left to pass.`}
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest("button")) return;
            drag.current = { x: e.clientX, id: e.pointerId };
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => drag.current && setDx(e.clientX - drag.current.x)}
          onPointerUp={() => {
            if (!drag.current) return;
            drag.current = null;
            if (dx > SWIPE_THRESHOLD) decide("right");
            else if (dx < -SWIPE_THRESHOLD) decide("left");
            else setDx(0);
          }}
          onPointerCancel={() => {
            drag.current = null;
            setDx(0);
          }}
          className="relative z-10 cursor-grab select-none overflow-hidden rounded-3xl bg-night-850 shadow-2xl shadow-black/60 ring-1 ring-white/10 active:cursor-grabbing"
          style={{
            transform: `translateX(${offset}px) rotate(${rotation}deg)`,
            transition: drag.current ? "none" : `transform ${FLY_MS}ms ease-out`,
            opacity: flying ? 0 : 1,
          }}
        >
          <div className="relative aspect-[2/3] max-h-[46dvh] w-full overflow-hidden bg-night-800 sm:max-h-[62dvh]">
            {current.poster ? (
              <img src={current.poster.replace("/w342/", "/w500/")} alt="" draggable={false} className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full items-center justify-center p-6 text-center font-display text-2xl text-mist-300">{current.title}</div>
            )}
            <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-night-850 to-transparent" />
            {showMatch && (
              <span className="absolute left-3 top-3 rounded-full bg-night-950/85 px-2.5 py-1 text-xs font-bold text-amber-glow-300 ring-1 ring-amber-glow-400/30 backdrop-blur">
                {current.score}% match
              </span>
            )}
            {current.imdbRating !== null && (
              <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-night-950/85 px-2.5 py-1 text-xs font-semibold text-mist-100 ring-1 ring-white/10 backdrop-blur">
                <StarIcon className="h-3 w-3 text-amber-glow-400" /> <span className="text-mist-400">IMDb</span> {current.imdbRating.toFixed(1)}
              </span>
            )}
            {intent && (
              <span
                className={`absolute top-16 rounded-xl border-4 px-4 py-1 font-display text-3xl font-black uppercase tracking-wider ${
                  intent === "keep" ? "left-6 -rotate-12 border-emerald-400 text-emerald-300" : "right-6 rotate-12 border-red-400 text-red-300"
                }`}
                style={{ opacity: Math.min(1, Math.abs(offset) / SWIPE_THRESHOLD) }}
              >
                {intent}
              </span>
            )}
          </div>
          <div className="relative -mt-14 px-5 pb-5">
            <h3 className="font-display text-2xl font-bold leading-tight text-mist-50">{current.title}</h3>
            <p className="mt-0.5 text-sm text-mist-400">
              {[current.year, runtime(current.runtime), current.genres.slice(0, 3).join(", ")].filter(Boolean).join(" · ")}
            </p>
            {current.reasons[0] && <p className="mt-2 text-sm text-amber-glow-200/90">{current.reasons[0]}</p>}
            {current.overview && <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-mist-300 sm:line-clamp-3">{current.overview}</p>}
            <div className="mt-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                {streams.slice(0, 4).map((p) =>
                  p.logo ? (
                    <img
                      key={p.id}
                      src={p.logo}
                      alt=""
                      title={p.name}
                      draggable={false}
                      className={`h-6 w-6 rounded-md ${myServices.includes(p.id) ? "ring-2 ring-amber-glow-400" : "opacity-75"}`}
                    />
                  ) : null,
                )}
              </div>
              <button onClick={() => onDetails(current)} className="text-sm text-mist-400 underline-offset-4 hover:text-mist-100 hover:underline">
                More info
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="mt-6 flex items-center justify-center gap-5">
        <button
          onClick={() => decide("left")}
          aria-label="Pass"
          className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-red-400/50 bg-night-850 text-red-300 shadow-lg transition hover:scale-105 hover:border-red-400 hover:bg-red-400/10"
        >
          <XIcon className="h-7 w-7" />
        </button>
        <button
          onClick={() => onSeen(current)}
          aria-label="Seen it: skip without counting"
          title="Seen it: skip without counting"
          className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-night-850 text-mist-300 transition hover:border-white/30 hover:text-mist-50"
        >
          <EyeOffIcon className="h-5 w-5" />
        </button>
        <button
          onClick={() => decide("right")}
          aria-label="Keep"
          className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-emerald-400/50 bg-night-850 text-emerald-300 shadow-lg transition hover:scale-105 hover:border-emerald-400 hover:bg-emerald-400/10"
        >
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-7 w-7">
            <path d="M12 21s-7.5-4.6-9.5-9.4C1.2 8.4 3.3 5 6.7 5c2 0 3.4 1.1 4.3 2.4h2C13.9 6.1 15.3 5 17.3 5c3.4 0 5.5 3.4 4.2 6.6C19.5 16.4 12 21 12 21z" />
          </svg>
        </button>
      </div>
      <p className="mt-3 text-center text-xs text-mist-500">
        Keep {TARGET_KEEPS} and we&apos;ll name tonight&apos;s pick. Drag, tap, or use ← → keys.
        {kept.length > 0 && (
          <>
            {" "}
            <button onClick={() => setPhase("result")} className="text-mist-300 underline-offset-4 hover:underline">
              Pick from my {kept.length} keep{kept.length === 1 ? "" : "s"} now
            </button>
          </>
        )}
      </p>
    </div>
  );
}
