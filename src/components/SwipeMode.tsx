"use client";

import { useEffect, useRef, useState, type ComponentType, type SVGProps } from "react";
import { PawPrint } from "./art";
import * as G from "./glyphs";
import { DiceIcon, StarIcon } from "./icons";
import { SwipeHunt } from "./SwipeHunt";
import type { Recommendation } from "./types";

/** TMDB movie genres offered as starting points (TV Movie left out). */
export const GENRE_CHOICES: { id: number; name: string; Icon: ComponentType<SVGProps<SVGSVGElement>> }[] = [
  { id: 28, name: "Action", Icon: G.ActionGlyph },
  { id: 12, name: "Adventure", Icon: G.AdventureGlyph },
  { id: 16, name: "Animation", Icon: G.AnimationGlyph },
  { id: 35, name: "Comedy", Icon: G.ComedyGlyph },
  { id: 80, name: "Crime", Icon: G.CrimeGlyph },
  { id: 99, name: "Documentary", Icon: G.DocumentaryGlyph },
  { id: 18, name: "Drama", Icon: G.DramaGlyph },
  { id: 10751, name: "Family", Icon: G.FamilyGlyph },
  { id: 14, name: "Fantasy", Icon: G.FantasyGlyph },
  { id: 36, name: "History", Icon: G.HistoryGlyph },
  { id: 27, name: "Horror", Icon: G.HorrorGlyph },
  { id: 10402, name: "Music", Icon: G.MusicGlyph },
  { id: 9648, name: "Mystery", Icon: G.MysteryGlyph },
  { id: 10749, name: "Romance", Icon: G.RomanceGlyph },
  { id: 878, name: "Sci-fi", Icon: G.SciFiGlyph },
  { id: 53, name: "Thriller", Icon: G.ThrillerGlyph },
  { id: 10752, name: "War", Icon: G.WarGlyph },
  { id: 37, name: "Western", Icon: G.WesternGlyph },
];

export const ERA_CHOICES: { id: "" | "classic" | "8090" | "2000s" | "recent"; label: string }[] = [
  { id: "", label: "Any era" },
  { id: "classic", label: "Classics" },
  { id: "8090", label: "80s & 90s" },
  { id: "2000s", label: "2000s" },
  { id: "recent", label: "Recent" },
];

/** Fetch tailored picks after this many positive swipes. */
const TAILOR_AT = [2, 5, 9];

/** A little stack of cards that shuffles while a deck is being dealt. */
function DealingStack({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center gap-4 py-10" role="status" aria-live="polite">
      <div className="relative h-36 w-24">
        {[
          { r: "-8deg", sx: "-26px", d: "0ms", c: "bg-night-700" },
          { r: "6deg", sx: "24px", d: "120ms", c: "bg-night-600" },
          { r: "-2deg", sx: "-10px", d: "240ms", c: "bg-night-500" },
        ].map((c, i) => (
          <div
            key={i}
            className={`absolute inset-0 animate-shuffle rounded-xl ${c.c} ring-1 ring-white/10`}
            style={{ ["--r" as string]: c.r, ["--sx" as string]: c.sx, animationDelay: c.d }}
          />
        ))}
        <div className="absolute inset-0 flex items-center justify-center">
          <PawPrint className="h-8 w-8 animate-paw text-amber-glow-400" />
        </div>
      </div>
      <p className="text-sm text-mist-400">{label}</p>
    </div>
  );
}

/** What the page shares with Swipe hunt: filters, the seen list, Letterboxd and helpers. */
export interface SwipeContext {
  imdbEnabled: boolean;
  imdbOptions: number[];
  region: string;
  services: number[] | undefined; // only set when "only show what I can stream" is on
  myServices: number[];
  excludeIds: () => number[];
  excludeTitles: () => string[] | undefined;
  seenIds: Set<number>;
  /** Add to the seen list quietly (no toast): used for "seen it, loved it" swipes. */
  rememberSeen: (r: Recommendation) => void;
  onDetails: (r: Recommendation) => void;
  onShare: (text: string) => void;
  /** Where to watch + Letterboxd buttons, rendered by the page. */
  filterButtons: React.ReactNode;
}

export function SwipeMode({
  ctx,
  resetSignal = 0,
  onActive,
}: {
  ctx: SwipeContext;
  /** Bump to send the viewer back to genre picking (the header's "New hunt"). */
  resetSignal?: number;
  /** Tells the page whether a swipe session is on screen. */
  onActive?: (active: boolean) => void;
}) {
  const [genres, setGenres] = useState<number[]>([]);
  const [era, setEra] = useState<(typeof ERA_CHOICES)[number]["id"]>("");
  const [minImdb, setMinImdb] = useState(0);
  const [deck, setDeck] = useState<Recommendation[] | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  // IMDb ratings fetched lazily for cards actually shown (saves OMDb's daily lookups).
  const [ratings, setRatings] = useState<Map<number, number | null>>(new Map());
  const requested = useRef<Set<number>>(new Set());
  const imdbStopped = useRef(false);
  const [session, setSession] = useState(0);
  const [loading, setLoading] = useState(false);
  const [tailoring, setTailoring] = useState(false);
  const [freshCount, setFreshCount] = useState(0);
  const [freshIds, setFreshIds] = useState<Set<number>>(new Set());
  const tailoredAt = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const reqId = useRef(0);
  const deckRef = useRef<Recommendation[]>([]);
  deckRef.current = deck ?? [];

  const genreNames = genres.map((g) => GENRE_CHOICES.find((c) => c.id === g)!.name);

  useEffect(() => {
    if (resetSignal) setDeck(null);
  }, [resetSignal]);
  useEffect(() => {
    onActive?.(deck !== null);
  }, [deck, onActive]);

  function toggleGenre(id: number) {
    setGenres((gs) => (gs.includes(id) ? gs.filter((g) => g !== id) : [...gs, id].slice(-2)));
  }

  async function start(imdb = minImdb) {
    const id = ++reqId.current;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/deck", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          genres,
          era: era || undefined,
          minImdb: ctx.imdbEnabled ? imdb : undefined,
          region: ctx.region,
          services: ctx.services,
          exclude: ctx.excludeIds(),
          excludeTitles: ctx.excludeTitles(),
        }),
      });
      const json = await res.json();
      if (id !== reqId.current) return;
      if (!res.ok) throw new Error(json.error ?? "Couldn't deal a deck");
      // Filter seen films once, when the deck is dealt; nothing disappears mid-session.
      setDeck((json.results as Recommendation[]).filter((r) => !ctx.seenIds.has(r.id)));
      setFreshIds(new Set());
      tailoredAt.current = 0;
      setNotes(json.notes ?? []);
      setSession((s) => s + 1);
    } catch (e) {
      if (id === reqId.current) setError((e as Error).message);
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }

  /** Look up IMDb ratings for cards about to be shown, a few at a time. */
  async function needRatings(cards: Recommendation[]) {
    if (!ctx.imdbEnabled || imdbStopped.current) return;
    const todo = cards.filter((r) => r.imdbRating === null && r.imdbUrl && !requested.current.has(r.id));
    if (!todo.length) return;
    todo.forEach((r) => requested.current.add(r.id));
    const ttOf = (r: Recommendation) => r.imdbUrl!.match(/tt\d+/)?.[0];
    try {
      const ids = todo.map(ttOf).filter(Boolean).join(",");
      const res = await fetch(`/api/imdb?ids=${ids}`);
      const json = await res.json();
      if (!res.ok) return;
      setRatings((m) => {
        const out = new Map(m);
        for (const r of todo) {
          const tt = ttOf(r);
          if (tt && tt in json.ratings) out.set(r.id, json.ratings[tt]);
        }
        return out;
      });
      if (json.limited) {
        imdbStopped.current = true;
        setNotes((n) => [...new Set([...n, "IMDb ratings are unavailable right now (daily lookup limit reached)."])]);
      }
    } catch {}
  }

  /** Ask the recommender for films like these seeds, staying in the chosen genres. */
  async function recommendFrom(seedIds: number[], excludeIds: number[], limit: number): Promise<Recommendation[]> {
    const res = await fetch("/api/recommend", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        movies: seedIds.slice(0, 5),
        requiredTraits: genres.map((g) => `genre:${g}`),
        minImdb: ctx.imdbEnabled ? minImdb : undefined,
        region: ctx.region,
        services: ctx.services,
        exclude: [...ctx.excludeIds(), ...excludeIds],
        excludeTitles: ctx.excludeTitles(),
        limit,
        // Without an IMDb filter the server skips ratings; we fetch them for cards we show.
        skipImdb: !(ctx.imdbEnabled && minImdb),
      }),
    });
    const json = await res.json();
    return res.ok ? (json.results ?? []) : [];
  }

  /**
   * Every couple of positive swipes, use them as a mini-pack and slip films like them into the
   * pool. The swipe queue decides when to show them, so nothing on screen changes.
   */
  async function tailor(positiveIds: number[]) {
    // A few well-timed fetches (each one costs TMDB and IMDb lookups), not one per swipe.
    const due = TAILOR_AT.find((n) => positiveIds.length >= n && tailoredAt.current < n);
    if (!due) return;
    tailoredAt.current = due;
    setTailoring(true);
    try {
      const fresh = await recommendFrom(positiveIds.slice(-5), deckRef.current.map((r) => r.id), 16);
      const have = new Set(deckRef.current.map((r) => r.id));
      const added = fresh.filter((r) => !have.has(r.id));
      if (added.length) {
        setDeck((d) => [...(d ?? []), ...added]);
        setFreshIds((f) => new Set([...f, ...added.map((r) => r.id)]));
        setFreshCount(added.length);
        setTimeout(() => setFreshCount(0), 3500);
      }
    } catch {
    } finally {
      setTailoring(false);
    }
  }

  // ---- Setup ------------------------------------------------------------------
  if (!deck) {
    return (
      <section className="animate-rise" aria-labelledby="swipe-setup-title">
        <div className="rounded-3xl border border-white/[0.07] bg-night-850/70 p-5 sm:p-6">
          <h2 id="swipe-setup-title" className="font-display text-2xl font-semibold text-mist-50">
            What are you in the mood for?
          </h2>
          <p className="mt-1 text-sm text-mist-400">
            Pick a genre (or two), then swipe: want it, nope, or seen it and loved it. We learn your taste as you go,
            then pick something you haven&apos;t swiped.
          </p>

          <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Genres">
            <button
              onClick={() => setGenres([])}
              aria-pressed={genres.length === 0}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition active:scale-95 ${
                genres.length === 0
                  ? "border-amber-glow-400/70 bg-amber-glow-400/15 text-amber-glow-200"
                  : "border-white/10 text-mist-300 hover:border-white/25 hover:text-mist-50"
              }`}
            >
              <DiceIcon className="h-4 w-4" strokeWidth={1.6} /> Anything
            </button>
            {GENRE_CHOICES.map((g) => {
              const on = genres.includes(g.id);
              return (
                <button
                  key={g.id}
                  onClick={() => toggleGenre(g.id)}
                  aria-pressed={on}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition active:scale-95 ${
                    on
                      ? "border-amber-glow-400/70 bg-amber-glow-400/15 text-amber-glow-200"
                      : "border-white/10 text-mist-300 hover:border-white/25 hover:text-mist-50"
                  }`}
                >
                  <g.Icon className="h-4 w-4" /> {g.name}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-mist-500">
            {genres.length === 2
              ? `Movies that are both ${genreNames[0].toLowerCase()} and ${genreNames[1].toLowerCase()}.`
              : "Pick up to two to combine them, e.g. Comedy + Horror."}
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-2" role="group" aria-label="Era">
            {ERA_CHOICES.map((e) => (
              <button
                key={e.id || "any"}
                onClick={() => setEra(e.id)}
                aria-pressed={era === e.id}
                className={`rounded-full px-3 py-1 text-sm transition active:scale-95 ${
                  era === e.id ? "bg-mist-100 font-semibold text-night-950" : "text-mist-400 hover:text-mist-100"
                }`}
              >
                {e.label}
              </button>
            ))}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-5">
            {ctx.imdbEnabled && (
              <label className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-sm text-mist-200">
                <StarIcon className="h-3.5 w-3.5 text-amber-glow-400" />
                Min IMDb
                <select
                  value={minImdb}
                  onChange={(e) => setMinImdb(Number(e.target.value))}
                  className="appearance-none bg-transparent font-semibold text-mist-50 outline-none"
                >
                  {ctx.imdbOptions.map((v) => (
                    <option key={v} value={v} className="bg-night-900">
                      {v ? `${v}+` : "Any"}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {ctx.filterButtons}
          </div>

          <button
            onClick={() => start()}
            disabled={loading}
            className="group mt-6 inline-flex items-center gap-2.5 rounded-2xl bg-amber-glow-400 px-7 py-3.5 font-display text-lg font-semibold text-night-950 shadow-lg shadow-amber-glow-500/20 transition hover:-translate-y-0.5 hover:bg-amber-glow-300 active:translate-y-0 active:scale-95 disabled:cursor-wait disabled:opacity-70"
          >
            <PawPrint className="h-5 w-5 transition group-hover:rotate-12" />
            {loading ? "Dealing the deck…" : "Start swiping"}
          </button>
          {error && <p className="mt-3 text-sm text-red-300">{error}</p>}
          {loading && <DealingStack label="Shuffling a fresh deck…" />}
        </div>
      </section>
    );
  }

  // ---- Swiping ------------------------------------------------------------------
  return (
    <section aria-label="Swipe hunt" className="animate-rise">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-mist-400">Hunting</span>
          {(genreNames.length ? genreNames : ["anything"]).map((n) => (
            <span key={n} className="rounded-full bg-amber-glow-400/10 px-2.5 py-0.5 font-semibold text-amber-glow-200 ring-1 ring-amber-glow-400/25">
              {n}
            </span>
          ))}
          {era && <span className="rounded-full bg-white/5 px-2.5 py-0.5 text-mist-200 ring-1 ring-white/10">{ERA_CHOICES.find((e) => e.id === era)!.label}</span>}
          {tailoring && (
            <span className="inline-flex animate-fade-in items-center gap-1.5 text-xs text-mist-400">
              <span className="h-1.5 w-1.5 animate-ping rounded-full bg-amber-glow-400" /> Learning from your swipes…
            </span>
          )}
          {!tailoring && freshCount > 0 && (
            <span className="inline-flex animate-fade-in items-center gap-1 rounded-full bg-emerald-400/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-400/30">
              <PawPrint className="h-3 w-3" /> Found {freshCount} more for you
            </span>
          )}
        </div>
        <button onClick={() => setDeck(null)} className="text-sm text-mist-400 underline-offset-4 hover:text-mist-100 hover:underline">
          Change genre
        </button>
      </div>
      {notes.map((n) => (
        <p key={n} className="-mt-3 mb-4 text-sm text-mist-500">
          {n}
        </p>
      ))}
      {loading ? (
        <DealingStack label="Re-dealing with your new filter…" />
      ) : deck.length ? (
        <SwipeHunt
          key={session}
          results={deck}
          freshIds={freshIds}
          myServices={ctx.myServices}
          onDetails={ctx.onDetails}
          onBrowse={() => setDeck(null)}
          browseLabel="Change genre"
          onShare={ctx.onShare}
          onPositive={tailor}
          onLove={ctx.rememberSeen}
          onSeenPick={ctx.rememberSeen}
          fetchPicks={(seeds, exclude) => recommendFrom(seeds, exclude, 30)}
          ratings={ratings}
          onNeedRatings={needRatings}
          imdb={
            ctx.imdbEnabled
              ? {
                  value: minImdb,
                  options: ctx.imdbOptions,
                  onChange: (v) => {
                    setMinImdb(v);
                    start(v);
                  },
                }
              : undefined
          }
        />
      ) : (
        <div className="rounded-3xl border border-white/[0.07] bg-night-850/70 p-8 text-center">
          <p className="text-mist-300">Nothing left in this deck. Try another genre or loosen your filters.</p>
          <button onClick={() => setDeck(null)} className="mt-4 rounded-xl bg-amber-glow-400 px-5 py-2.5 font-semibold text-night-950">
            Change genre
          </button>
        </div>
      )}
    </section>
  );
}
