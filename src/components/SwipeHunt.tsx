"use client";

/* eslint-disable @next/next/no-img-element -- TMDB posters are already sized by the CDN */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PawPrint, WolfHead } from "./art";
import { CheckIcon, PlayIcon, ShareIcon, StarIcon, UndoIcon, XIcon } from "./icons";
import {
  becauseOf,
  buildIdf,
  buildProfile,
  chooseNext,
  confidence,
  MAX_SWIPES,
  meterLabel,
  MIN_SWIPES_AUTO,
  MIN_SWIPES_TO_PICK,
  POSITIVE,
  predict,
  rankPicks,
  type Signal,
  type Swipe,
} from "./swipeBrain";
import type { Recommendation } from "./types";

const SWIPE_THRESHOLD = 110;
const FLY_MS = 300;

type Phase = "swipe" | "picking" | "reveal" | "locked";
type Fly = "left" | "right" | "up" | "down";
const FLY_SIGNAL: Record<Fly, Signal> = { left: "nope", right: "want", up: "love", down: "skip" };

function runtime(min: number | null) {
  if (!min) return null;
  const h = Math.floor(min / 60);
  return h ? `${h}h ${String(min % 60).padStart(2, "0")}m` : `${min}m`;
}

/** Same image for the peek card and the top card, so nothing reloads when a card moves up. */
const big = (poster: string | null) => (poster ? poster.replace("/w342/", "/w500/") : null);

const buzz = () => {
  try {
    navigator.vibrate?.(10);
  } catch {}
};

// Paw prints that burst out from the poster when a pick is locked in.
const BURST = Array.from({ length: 10 }, (_, i) => {
  const angle = (i / 10) * Math.PI * 2 + 0.3;
  const dist = 120 + (i % 3) * 30;
  return { bx: `${Math.cos(angle) * dist}px`, by: `${Math.sin(angle) * dist}px`, br: `${(i % 2 ? 1 : -1) * (30 + i * 9)}deg`, delay: `${(i % 4) * 40}ms` };
});

const STAMP: Record<Signal, { text: string; cls: string } | null> = {
  want: { text: "Want", cls: "left-6 -rotate-12 border-emerald-400 text-emerald-300" },
  nope: { text: "Nope", cls: "right-6 rotate-12 border-red-400 text-red-300" },
  love: { text: "Loved it", cls: "left-1/2 -translate-x-1/2 border-amber-glow-400 text-amber-glow-300" },
  skip: null,
};

export function SwipeHunt({
  results,
  freshIds,
  myServices,
  onDetails,
  onBrowse,
  onShare,
  imdb,
  onPositive,
  onLove,
  onSeenPick,
  fetchPicks,
  ratings,
  onNeedRatings,
  browseLabel = "Change genre",
}: {
  /** The pool to swipe through. May grow while swiping (tailored picks). */
  results: Recommendation[];
  /** Ids added from tailored picks; they get a small boost once the profile is trusted. */
  freshIds: Set<number>;
  myServices: number[];
  onDetails: (r: Recommendation) => void;
  onBrowse: () => void;
  onShare: (text: string) => void;
  imdb?: { value: number; options: number[]; onChange: (v: number) => void };
  /** After each positive swipe, with every positive id so far (used to fetch tailored cards). */
  onPositive?: (positiveIds: number[]) => void;
  /** "Seen it & loved it": remember as seen so it's left out of future hunts. */
  onLove?: (r: Recommendation) => void;
  /** "Seen it" on the reveal screen. */
  onSeenPick?: (r: Recommendation) => void;
  /** Fresh, unswiped candidates for the final pick, from the viewer's strongest positives. */
  fetchPicks: (seedIds: number[], excludeIds: number[]) => Promise<Recommendation[]>;
  /** IMDb ratings fetched lazily by the page, by movie id. */
  ratings?: Map<number, number | null>;
  /** Ask the page to look up IMDb ratings for cards about to be shown. */
  onNeedRatings?: (cards: Recommendation[]) => void;
  browseLabel?: string;
}) {
  const [history, setHistory] = useState<Swipe[]>([]);
  const [currentId, setCurrentId] = useState<number | null>(null);
  const [nextId, setNextId] = useState<number | null>(null);
  const [shownIds, setShownIds] = useState<number[]>([]);
  const [phase, setPhase] = useState<Phase>("swipe");
  const [picks, setPicks] = useState<Recommendation[]>([]);
  const [pickIdx, setPickIdx] = useState(0);
  const [customPick, setCustomPick] = useState<Recommendation | null>(null);
  const [resumeAt, setResumeAt] = useState(0); // after "Keep swiping", don't auto-finish straight away
  const [dx, setDx] = useState(0);
  const [dy, setDy] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [flying, setFlying] = useState<Fly | null>(null);
  const [pulse, setPulse] = useState(0);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const byId = useMemo(() => new Map(results.map((r) => [r.id, r])), [results]);
  const idf = useMemo(() => buildIdf(results), [results]);
  const profile = useMemo(() => buildProfile(history, byId, idf), [history, byId, idf]);
  const decided = useMemo(() => new Set(history.map((s) => s.id)), [history]);
  const conf = confidence(history);
  const positives = history.filter((s) => POSITIVE.includes(s.signal));
  const wants = history.filter((s) => s.signal === "want").map((s) => byId.get(s.id)).filter((r): r is Recommendation => Boolean(r));
  const current = currentId !== null ? byId.get(currentId) : undefined;
  const next = nextId !== null ? byId.get(nextId) : undefined;

  const pickNext = useCallback(
    (exclude: Set<number>, hist: Swipe[], shown: number[]) =>
      chooseNext(results, {
        exclude,
        history: hist,
        shown: shown.map((id) => byId.get(id)).filter((r): r is Recommendation => Boolean(r)),
        profile: buildProfile(hist, byId, idf),
        idf,
        freshIds,
      }),
    [results, byId, idf, freshIds],
  );

  // Deal the first two cards once. After that the queue is locked: the card on screen and the one
  // peeking behind it never change underneath you; re-ranking only affects the cards after them.
  useEffect(() => {
    if (currentId !== null || !results.length) return;
    const first = pickNext(new Set(), [], []);
    if (!first) return;
    const second = pickNext(new Set([first.id]), [], [first.id]);
    setCurrentId(first.id);
    setNextId(second?.id ?? null);
    setShownIds([first.id]);
    // Only when the deck first arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [results.length > 0]);

  // A new deck: bring the card and its buttons into view (matters most on phones).
  useEffect(() => {
    const t = setTimeout(() => rootRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
    return () => clearTimeout(t);
  }, []);

  // Load the next posters ahead of time so cards never flash in empty, and ask for their IMDb ratings.
  useEffect(() => {
    const upcoming = [current, next].filter((r): r is Recommendation => Boolean(r));
    for (const r of upcoming) {
      const src = big(r.poster);
      if (src) new Image().src = src;
    }
    if (upcoming.length) onNeedRatings?.(upcoming);
    // Only when the dealt cards change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentId, nextId]);

  // On the reveal, rate the pick and the alternates people will look at.
  useEffect(() => {
    if (phase !== "reveal") return;
    const shown = [customPick ?? picks[pickIdx], ...picks.slice(pickIdx + 1, pickIdx + 5)].filter(
      (r): r is Recommendation => Boolean(r),
    );
    if (shown.length) onNeedRatings?.(shown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, pickIdx, customPick, picks]);

  const imdbOf = (r: Recommendation) => r.imdbRating ?? ratings?.get(r.id) ?? null;

  const finish = useCallback(async () => {
    setPhase("picking");
    const swiped = [...decided];
    // Seeds: the positives most central to your taste.
    const seeds = [...positives]
      .map((s) => byId.get(s.id))
      .filter((r): r is Recommendation => Boolean(r))
      .sort((a, b) => predict(b, profile, idf) - predict(a, profile, idf))
      .slice(0, 5)
      .map((r) => r.id);
    let fresh: Recommendation[] = [];
    try {
      if (seeds.length >= 2) fresh = await fetchPicks(seeds, swiped);
    } catch {}
    const leftovers = results.filter((r) => !decided.has(r.id));
    const pool = [...fresh, ...leftovers.filter((r) => !fresh.some((f) => f.id === r.id))];
    const ranked = rankPicks(pool, { profile, idf, history, byId });
    setPicks(ranked);
    setPickIdx(0);
    setCustomPick(null);
    setTimeout(() => setPhase("reveal"), 500);
  }, [decided, positives, byId, profile, idf, fetchPicks, results, history]);

  // Finish on our own once we're confident (and you've swiped enough), or at the cap.
  useEffect(() => {
    if (phase !== "swipe" || flying) return;
    const n = history.length;
    const outOfCards = !current && n > 0;
    const confident = n >= Math.max(MIN_SWIPES_AUTO, resumeAt + MIN_SWIPES_TO_PICK) && conf >= 1;
    const capped = n >= Math.max(MAX_SWIPES, resumeAt + MIN_SWIPES_TO_PICK);
    if (outOfCards || confident || capped) finish();
  }, [phase, flying, history.length, current, conf, resumeAt, finish]);

  function decide(dir: Fly) {
    if (!current || flying || phase !== "swipe") return;
    const r = current;
    const signal = FLY_SIGNAL[dir];
    buzz();
    setPulse((p) => p + 1);
    setFlying(dir);
    setTimeout(() => {
      const hist = [...history, { id: r.id, signal }];
      const shown = [...shownIds, ...(nextId !== null ? [nextId] : [])];
      const exclude = new Set([...hist.map((s) => s.id), ...(nextId !== null ? [nextId] : [])]);
      const after = pickNext(exclude, hist, shown);
      setHistory(hist);
      setCurrentId(nextId);
      setNextId(after?.id ?? null);
      setShownIds(shown);
      if (signal === "love") onLove?.(r);
      if (POSITIVE.includes(signal)) onPositive?.(hist.filter((s) => POSITIVE.includes(s.signal)).map((s) => s.id));
      setFlying(null);
      setDx(0);
      setDy(0);
    }, FLY_MS);
  }

  function undo() {
    if (flying || !history.length) return;
    const last = history[history.length - 1];
    setHistory(history.slice(0, -1));
    setNextId(currentId);
    setCurrentId(last.id);
  }

  // Keyboard: ← nope, → want, ↑ loved it, ↓ skip, Backspace undo.
  useEffect(() => {
    if (phase !== "swipe") return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input, textarea, select, [role=dialog]")) return;
      const map: Record<string, Fly> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };
      if (map[e.key]) {
        e.preventDefault();
        decide(map[e.key]);
      }
      if (e.key === "Backspace") undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ---- Picking --------------------------------------------------------------
  if (phase === "picking") {
    return (
      <div className="flex flex-col items-center gap-4 py-16" role="status" aria-live="polite">
        <WolfHead className="h-16 w-16 animate-pulse" />
        <p className="font-display text-xl text-mist-100">Sniffing out tonight&apos;s pick…</p>
        <p className="text-sm text-mist-500">Matching {history.length} swipes against fresh films you haven&apos;t swiped.</p>
      </div>
    );
  }

  // ---- Reveal / locked ----------------------------------------------------------
  if (phase === "reveal" || phase === "locked") {
    const pick = customPick ?? picks[pickIdx];
    if (!pick) {
      return (
        <div className="mx-auto max-w-md animate-rise rounded-3xl border border-white/[0.07] bg-night-850/70 p-8 text-center">
          <WolfHead className="mx-auto h-14 w-14 opacity-80" />
          <h3 className="mt-3 font-display text-2xl font-semibold text-mist-50">The trail went cold</h3>
          <p className="mt-2 text-sm text-mist-400">We ran out of fresh picks for this genre. Try another, or loosen your filters.</p>
          <button onClick={onBrowse} className="mt-6 rounded-xl bg-amber-glow-400 px-5 py-2.5 font-semibold text-night-950 active:scale-95">
            {browseLabel}
          </button>
        </div>
      );
    }
    const locked = phase === "locked";
    const streams = pick.watch?.stream ?? [];
    const because = becauseOf(pick, history, byId);
    const alternates = picks.slice(pickIdx + 1).filter((r) => r.id !== pick.id).slice(0, 4);
    const wantList = wants.filter((r) => r.id !== pick.id);
    const nextPick = () => {
      setCustomPick(null);
      setPickIdx((i) => i + 1);
    };

    return (
      <div className="mx-auto max-w-3xl animate-rise">
        <div className="relative rounded-3xl border border-amber-glow-400/25 bg-gradient-to-b from-night-800 to-night-900 p-6 sm:p-8">
          <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl">
            <div
              className={`absolute -right-24 -top-24 h-72 w-72 rounded-full bg-amber-glow-400/10 blur-3xl transition-opacity duration-700 ${
                locked ? "opacity-100" : "opacity-60"
              }`}
            />
          </div>
          <div className="relative flex flex-col items-center gap-6 sm:flex-row sm:items-start">
            <div className="relative w-48 flex-none">
              {locked &&
                BURST.map((b, i) => (
                  <PawPrint
                    key={i}
                    aria-hidden="true"
                    className="pointer-events-none absolute left-[calc(50%-12px)] top-[calc(50%-12px)] z-20 h-6 w-6 animate-burst text-amber-glow-400"
                    style={{ ["--bx" as string]: b.bx, ["--by" as string]: b.by, ["--br" as string]: b.br, animationDelay: b.delay }}
                  />
                ))}
              {pick.poster ? (
                <img
                  key={`${pick.id}-${locked}`}
                  src={big(pick.poster)!}
                  alt=""
                  className={`relative w-48 rounded-2xl shadow-2xl shadow-black/60 ring-1 ring-white/10 ${
                    locked ? "animate-glow ring-2 ring-amber-glow-400" : "animate-flip-in"
                  }`}
                />
              ) : (
                <div className="flex aspect-[2/3] w-48 items-center justify-center rounded-2xl bg-night-700 p-4 text-center font-display">
                  {pick.title}
                </div>
              )}
            </div>
            <div key={pick.id} className="min-w-0 flex-1 animate-fade-in text-center sm:text-left">
              <p className="flex items-center justify-center gap-2 text-sm font-semibold uppercase tracking-[0.2em] text-amber-glow-400 sm:justify-start">
                <WolfHead className="h-5 w-5" /> {locked ? "Locked in. Enjoy the hunt." : "Tonight's pick"}
              </p>
              <h3 className="mt-2 font-display text-3xl font-bold leading-tight text-mist-50 sm:text-4xl">{pick.title}</h3>
              <p className="mt-1 text-sm text-mist-400">
                {[pick.year, runtime(pick.runtime), pick.genres.slice(0, 3).join(", ")].filter(Boolean).join(" · ")}
                {imdbOf(pick) !== null && (
                  <span className="animate-fade-in">
                    {" · "}
                    <StarIcon className="inline h-3 w-3 text-amber-glow-400" /> IMDb {imdbOf(pick)!.toFixed(1)}
                  </span>
                )}
              </p>
              {because && <p className="mt-3 text-sm font-semibold text-amber-glow-200">{because}</p>}
              {pick.reasons[0] && <p className="mt-1 text-sm text-mist-300">{pick.reasons[0]}</p>}
              {pick.overview && (
                <p className={`mt-3 text-sm leading-relaxed text-mist-300 ${locked ? "line-clamp-5" : "line-clamp-3"}`}>{pick.overview}</p>
              )}

              {!locked ? (
                <>
                  <div className="mt-6 flex flex-wrap justify-center gap-2 sm:justify-start">
                    <button
                      onClick={() => {
                        buzz();
                        setPhase("locked");
                      }}
                      className="inline-flex items-center gap-2 rounded-2xl bg-amber-glow-400 px-6 py-3 font-display text-lg font-semibold text-night-950 shadow-lg shadow-amber-glow-500/20 transition hover:-translate-y-0.5 hover:bg-amber-glow-300 active:translate-y-0 active:scale-95"
                    >
                      <CheckIcon className="h-5 w-5" /> Lock it in
                    </button>
                    <button
                      onClick={() => {
                        if (!customPick) setHistory((h) => [...h, { id: pick.id, signal: "nope" }]);
                        nextPick();
                      }}
                      className="rounded-2xl border border-white/10 px-4 py-3 text-mist-200 transition hover:border-white/25 active:scale-95"
                    >
                      Not feeling it
                    </button>
                    <button
                      onClick={() => {
                        onSeenPick?.(pick);
                        nextPick();
                      }}
                      className="rounded-2xl border border-white/10 px-4 py-3 text-mist-200 transition hover:border-white/25 active:scale-95"
                    >
                      Seen it
                    </button>
                  </div>
                  <button
                    onClick={() => {
                      setResumeAt(history.length);
                      setPhase("swipe");
                    }}
                    disabled={!current}
                    className="mt-3 text-sm text-mist-400 underline-offset-4 hover:text-mist-100 hover:underline disabled:opacity-40"
                  >
                    Keep swiping to sharpen it
                  </button>
                </>
              ) : (
                <div className="animate-fade-in">
                  {streams.length > 0 ? (
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5 sm:justify-start">
                      <span className="text-xs text-mist-500">Stream on</span>
                      {streams.slice(0, 5).map((p) => (
                        <span
                          key={p.id}
                          className={`inline-flex items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-2.5 text-xs ring-1 ${
                            myServices.includes(p.id)
                              ? "bg-amber-glow-400/10 text-amber-glow-200 ring-amber-glow-400/40"
                              : "bg-white/5 text-mist-200 ring-white/10"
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
                        className="inline-flex items-center gap-1.5 rounded-xl bg-amber-glow-400 px-4 py-2.5 font-semibold text-night-950 transition hover:bg-amber-glow-300 active:scale-95"
                      >
                        <PlayIcon className="h-4 w-4" /> Watch trailer
                      </a>
                    )}
                    <button
                      onClick={() => onShare(`Tonight's pick on Wolfpack Picks: ${pick.title}${pick.year ? ` (${pick.year})` : ""}`)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 px-4 py-2.5 text-mist-200 transition hover:border-white/25 active:scale-95"
                    >
                      <ShareIcon className="h-4 w-4" /> Share
                    </button>
                    <button
                      onClick={() => onDetails(pick)}
                      className="rounded-xl border border-white/10 px-4 py-2.5 text-mist-200 transition hover:border-white/25 active:scale-95"
                    >
                      Details
                    </button>
                    <button onClick={() => setPhase("reveal")} className="rounded-xl px-4 py-2.5 text-mist-400 transition hover:text-mist-100">
                      Change my mind
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {!locked && (alternates.length > 0 || wantList.length > 0) && (
          <div className="mt-6 grid animate-fade-in gap-6 sm:grid-cols-2" style={{ animationDelay: "250ms" }}>
            {alternates.length > 0 && <PickRow title="Also on the trail" items={alternates} onPick={(r) => setCustomPick(r)} />}
            {wantList.length > 0 && <PickRow title="You wanted to watch" items={wantList} onPick={(r) => setCustomPick(r)} />}
          </div>
        )}
        <p className="mt-6 text-center text-sm">
          <button onClick={onBrowse} className="text-mist-400 underline-offset-4 hover:text-mist-100 hover:underline">
            {browseLabel}
          </button>
        </p>
      </div>
    );
  }

  // ---- Swiping ----------------------------------------------------------------
  if (!current) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-mist-400">
        <PawPrint className="h-8 w-8 animate-paw text-amber-glow-400" />
        Dealing…
      </div>
    );
  }

  const fx = flying === "right" ? 720 : flying === "left" ? -720 : flying ? 0 : dx;
  const fy = flying === "up" ? -720 : flying === "down" ? 220 : flying ? 0 : dy;
  const rotation = flying === "up" || flying === "down" ? 0 : fx / 16;
  const dragSignal: Signal | null = flying
    ? FLY_SIGNAL[flying]
    : -dy > Math.abs(dx) && -dy > 30
      ? "love"
      : dx > 30
        ? "want"
        : dx < -30
          ? "nope"
          : null;
  const progress = flying ? 1 : Math.min(1, Math.max(Math.abs(dx), -dy) / SWIPE_THRESHOLD);
  const stamp = dragSignal ? STAMP[dragSignal] : null;
  const wash = dragSignal === "want" ? "bg-emerald-400" : dragSignal === "nope" ? "bg-red-500" : dragSignal === "love" ? "bg-amber-glow-400" : "bg-transparent";
  const streams = current.watch?.stream ?? [];
  const canPick = history.length >= MIN_SWIPES_TO_PICK && positives.length >= 2;

  const ctrl = "flex items-center justify-center rounded-full bg-night-850 shadow-lg transition hover:scale-105 active:scale-90";
  const buttons = [
    { key: "undo", label: "Undo", el: <UndoIcon className="h-5 w-5" />, cls: "h-11 w-11 border border-white/15 text-mist-300", on: undo, disabled: !history.length || Boolean(flying) },
    { key: "nope", label: "Nope", el: <XIcon className="h-7 w-7" />, cls: "h-16 w-16 border-2 border-red-400/50 text-red-300 hover:border-red-400 hover:bg-red-400/10", on: () => decide("left") },
    {
      key: "love",
      label: "Seen it, loved it",
      el: <StarIcon className="h-6 w-6" />,
      cls: "h-[3.25rem] w-[3.25rem] border-2 border-amber-glow-400/50 text-amber-glow-300 hover:border-amber-glow-400 hover:bg-amber-glow-400/10",
      on: () => decide("up"),
    },
    {
      key: "want",
      label: "Want to watch",
      el: (
        <svg key={pulse} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={`h-7 w-7 ${pulse ? "animate-pop" : ""}`}>
          <path d="M12 21s-7.5-4.6-9.5-9.4C1.2 8.4 3.3 5 6.7 5c2 0 3.4 1.1 4.3 2.4h2C13.9 6.1 15.3 5 17.3 5c3.4 0 5.5 3.4 4.2 6.6C19.5 16.4 12 21 12 21z" />
        </svg>
      ),
      cls: "h-16 w-16 border-2 border-emerald-400/50 text-emerald-300 hover:border-emerald-400 hover:bg-emerald-400/10",
      on: () => decide("right"),
    },
    { key: "skip", label: "No opinion", el: <span className="text-xs font-bold">Skip</span>, cls: "h-11 w-11 border border-white/15 text-mist-300", on: () => decide("down") },
  ];

  return (
    <div ref={rootRef} className="mx-auto flex max-w-md scroll-mt-4 animate-rise flex-col items-center">
      {/* Taste meter */}
      <div className="mb-4 w-full">
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="flex items-center gap-2">
            <span className="font-semibold text-mist-100">{meterLabel(conf)}</span>
            <span className="text-xs tabular-nums text-mist-500">{history.length} swipes</span>
          </span>
          <span className="flex items-center gap-2">
            {imdb && (
              <label className="inline-flex items-center gap-1.5 rounded-full border border-white/10 py-0.5 pl-2 pr-1 text-xs text-mist-400 transition hover:border-white/25">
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
            {canPick && (
              <button
                onClick={finish}
                className="animate-fade-in rounded-full bg-amber-glow-400 px-3 py-1 text-xs font-bold text-night-950 transition hover:bg-amber-glow-300 active:scale-95"
              >
                Pick for me
              </button>
            )}
          </span>
        </div>
        <div
          className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-night-700"
          role="progressbar"
          aria-valuenow={Math.round(conf * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="How well we know your taste"
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-amber-glow-600 to-amber-glow-300 transition-[width] duration-500"
            style={{ width: `${Math.max(4, conf * 100)}%` }}
          />
        </div>
      </div>

      {/* Card stack */}
      <div className="relative w-full">
        {next && (
          <div
            aria-hidden="true"
            className="absolute inset-0 overflow-hidden rounded-3xl bg-night-800 ring-1 ring-white/5"
            style={{
              transform: `translateY(${14 - 14 * progress}px) scale(${0.94 + 0.06 * progress})`,
              opacity: 0.55 + 0.45 * progress,
              transition: dragging ? "none" : `transform ${FLY_MS}ms ease-out, opacity ${FLY_MS}ms ease-out`,
            }}
          >
            {next.poster && <img src={big(next.poster)!} alt="" className="h-full w-full object-cover" draggable={false} />}
          </div>
        )}
        <div key={current.id} className="relative z-10">
          <div
            role="group"
            aria-label={`${current.title}. Swipe right if you want to watch it, left if not, up if you've seen it and loved it.`}
            onPointerDown={(e) => {
              if ((e.target as HTMLElement).closest("button") || flying) return;
              drag.current = { x: e.clientX, y: e.clientY };
              setDragging(true);
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (!drag.current) return;
              setDx(e.clientX - drag.current.x);
              setDy(Math.min(0, e.clientY - drag.current.y));
            }}
            onPointerUp={() => {
              if (!drag.current) return;
              drag.current = null;
              setDragging(false);
              if (-dy > SWIPE_THRESHOLD && -dy > Math.abs(dx)) decide("up");
              else if (dx > SWIPE_THRESHOLD) decide("right");
              else if (dx < -SWIPE_THRESHOLD) decide("left");
              else {
                setDx(0);
                setDy(0);
              }
            }}
            onPointerCancel={() => {
              drag.current = null;
              setDragging(false);
              setDx(0);
              setDy(0);
            }}
            className={`select-none overflow-hidden rounded-3xl bg-night-850 shadow-2xl shadow-black/60 ring-1 ring-white/10 ${
              dragging ? "cursor-grabbing" : "cursor-grab"
            }`}
            style={{
              touchAction: "none",
              transform: `translate(${fx}px, ${fy}px) rotate(${rotation}deg)`,
              opacity: flying ? 0 : 1,
              transition: dragging ? "none" : `transform ${FLY_MS}ms cubic-bezier(0.3, 0.6, 0.4, 1), opacity ${FLY_MS}ms ease-in`,
            }}
          >
            <div className="relative aspect-[2/3] max-h-[44dvh] w-full overflow-hidden bg-night-800 sm:max-h-[60dvh]">
              {current.poster ? (
                <img src={big(current.poster)!} alt="" draggable={false} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full items-center justify-center p-6 text-center font-display text-2xl text-mist-300">{current.title}</div>
              )}
              <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-night-850 to-transparent" />
              <div className={`pointer-events-none absolute inset-0 ${wash}`} style={{ opacity: dragSignal && dragSignal !== "skip" ? progress * 0.2 : 0 }} />
              {imdbOf(current) !== null && (
                <span className="absolute right-3 top-3 inline-flex animate-fade-in items-center gap-1 rounded-full bg-night-950/85 px-2.5 py-1 text-xs font-semibold text-mist-100 ring-1 ring-white/10 backdrop-blur">
                  <StarIcon className="h-3 w-3 text-amber-glow-400" /> <span className="text-mist-400">IMDb</span> {imdbOf(current)!.toFixed(1)}
                </span>
              )}
              {stamp && (
                <span
                  className={`absolute top-16 whitespace-nowrap rounded-xl border-4 px-4 py-1 font-display text-3xl font-black uppercase tracking-wider ${stamp.cls}`}
                  style={{ opacity: progress }}
                >
                  {stamp.text}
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
                <button onClick={() => onDetails(current)} className="text-sm text-mist-400 underline-offset-4 transition hover:text-mist-100 hover:underline">
                  More info
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="mt-5 grid w-full grid-cols-5 items-start gap-1 text-center text-[11px] text-mist-500">
        {buttons.map((b) => (
          <div key={b.key} className="flex flex-col items-center gap-1.5">
            <div className="flex h-16 items-center">
              <button
                onClick={b.on}
                disabled={b.disabled}
                aria-label={b.label}
                title={b.label}
                className={`${ctrl} ${b.cls} disabled:pointer-events-none disabled:opacity-30`}
              >
                {b.el}
              </button>
            </div>
            <span className="leading-tight">{b.label}</span>
          </div>
        ))}
      </div>
      <p className="mt-3 text-center text-xs text-mist-500">
        <span className="hidden sm:inline">Drag or use the arrow keys: → want · ← nope · ↑ loved it · ↓ skip. </span>
        {canPick ? "Tap Pick for me any time, or keep going and we'll call it." : "A few more swipes and we'll start picking."}
      </p>
    </div>
  );
}

/** A small row of posters you can tap to make tonight's pick. */
function PickRow({ title, items, onPick }: { title: string; items: Recommendation[]; onPick: (r: Recommendation) => void }) {
  return (
    <div>
      <h4 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-mist-500">{title}</h4>
      <ul className="mt-3 flex gap-3 overflow-x-auto pb-2">
        {items.slice(0, 6).map((r) => (
          <li key={r.id} className="w-20 flex-none">
            <button onClick={() => onPick(r)} className="group block w-full text-left">
              {r.poster ? (
                <img
                  src={r.poster}
                  alt=""
                  className="aspect-[2/3] w-full rounded-xl object-cover ring-1 ring-white/10 transition group-hover:-translate-y-0.5 group-hover:ring-amber-glow-400/50"
                />
              ) : (
                <div className="aspect-[2/3] w-full rounded-xl bg-night-700" />
              )}
              <span className="mt-1.5 line-clamp-2 block text-xs text-mist-300">{r.title}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
