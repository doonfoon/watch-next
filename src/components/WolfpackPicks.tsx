"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { NightScene, PawPrint, WolfHead } from "./art";
import { GamesGlyph, RestartGlyph } from "./glyphs";
import { ArrowRightIcon, DiceIcon, ShareIcon } from "./icons";
import { randomPack, SAMPLE_PACKS, type SamplePack } from "./packs";
import { MAX_PACK, MIN_PACK, Pack } from "./Pack";
import { IMDB_OPTIONS, Refine, TMDB_OPTIONS } from "./Refine";
import { EmptyTrail, LoadingTrail, MovieDrawer, ResultCard, ResultsSkeleton } from "./Results";
import { SearchBox } from "./SearchBox";
import { Traits } from "./Traits";
import { useWatchPrefs, WatchButton, WatchSettings } from "./WatchSettings";
import { MAX_EXCLUDE, useSeen } from "./seen";
import { AppModes, type AppMode } from "./ModeMenu";
import { SwipeMode } from "./SwipeMode";
import { LetterboxdPick } from "./LetterboxdPick";
import { useLetterboxd } from "./letterboxd";
import { LetterboxdButton, LetterboxdImport } from "./LetterboxdImport";
import type { Movie, Recommendation, RecommendResponse } from "./types";

const STEPS = [
  { title: "Build your pack", text: "Add 2–5 movies you're in the mood for. Three works best." },
  { title: "We find the scent", text: "Genres, themes, directors, era: whatever they have in common." },
  { title: "Hunt", text: "Get movies that share that thread, with the reasons why." },
];

interface HuntParams {
  picks: Movie[];
  modifier: string;
  minImdb: number;
  minTmdb: number;
  disabled: string[];
  /** Must-have trait ids; defaults to the current ones. */
  required?: string[];
}

const keyOf = (picks: Movie[]) => picks.map((p) => p.id).join(",");

/** Results shown at once; the server sends a few extra to refill spots cleared with "Seen it". */
const RESULTS_SHOWN = 24;
const RESULTS_FETCHED = 36;

export default function WolfpackPicks({ features }: { features: { ai: boolean; imdb: boolean } }) {
  const [picks, setPicks] = useState<Movie[]>([]);
  const [modifier, setModifier] = useState("");
  const [minImdb, setMinImdb] = useState(0);
  const [minTmdb, setMinTmdb] = useState(0);
  const [disabled, setDisabled] = useState<string[]>([]);
  const [required, setRequired] = useState<string[]>([]);
  const requiredRef = useRef(required);
  requiredRef.current = required;
  const [data, setData] = useState<RecommendResponse | null>(null);
  const [huntedKey, setHuntedKey] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingPack, setLoadingPack] = useState<string | null>(null);
  const [showAllPacks, setShowAllPacks] = useState(false);
  const lastPack = useRef<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Recommendation | null>(null);
  const [toast, setToast] = useState<{ msg: string; undo?: () => void } | null>(null);
  const seenStore = useSeen();
  const seenRef = useRef(seenStore.seen);
  seenRef.current = seenStore.seen;
  const lb = useLetterboxd();
  const lbRef = useRef(lb);
  lbRef.current = lb;
  const [lbOpen, setLbOpen] = useState(false);
  // Top-level experience: build a pack, or Swipe hunt from a genre.
  const [appMode, setAppModeState] = useState<AppMode>("pack");
  const setAppMode = useCallback((m: AppMode) => {
    setAppModeState(m);
    try {
      localStorage.setItem("wolfpack:app:v1", m);
    } catch {}
    const url = new URL(window.location.href);
    if (m !== "pack") url.searchParams.set("play", m);
    else url.searchParams.delete("play");
    window.history.replaceState(null, "", url);
  }, []);
  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search);
      const saved = localStorage.getItem("wolfpack:app:v1");
      const play = q.get("play");
      if (play === "swipe" || play === "letterboxd") setAppModeState(play);
      else if (q.get("pack")) setAppModeState("pack");
      else if (saved === "swipe" || saved === "letterboxd") setAppModeState(saved);
    } catch {}
  }, []);
  const lbAtOpen = useRef("");
  const [watchPrefs, setWatchPrefs] = useWatchPrefs();
  const [watchOpen, setWatchOpen] = useState(false);
  // hunt() reads the latest prefs without needing to be recreated.
  const watchRef = useRef(watchPrefs);
  watchRef.current = watchPrefs;
  const watchAtOpen = useRef("");

  const searchRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLElement>(null);
  const requestId = useRef(0);

  const full = picks.length >= MAX_PACK;
  const ready = picks.length >= MIN_PACK;
  const stale = data !== null && keyOf(picks) !== huntedKey;

  const showToast = useCallback((msg: string, undo?: () => void) => {
    const t = { msg, undo };
    setToast(t);
    setTimeout(() => setToast((cur) => (cur === t ? null : cur)), undo ? 5000 : 2600);
  }, []);

  const hunt = useCallback(
    async (p: HuntParams, { scroll = true } = {}) => {
      if (p.picks.length < MIN_PACK) return;
      const id = ++requestId.current;
      setLoading(true);
      setError(null);
      if (scroll) {
        requestAnimationFrame(() => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
      }
      try {
        const res = await fetch("/api/recommend", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            movies: p.picks.map((m) => m.id),
            disabledTraits: p.disabled,
            requiredTraits: p.required ?? requiredRef.current,
            exclude: [
              ...seenRef.current.slice(-MAX_EXCLUDE).map((m) => m.id),
              ...(lbRef.current.data.hide ? lbRef.current.feedIds : []),
            ],
            excludeTitles: lbRef.current.data.hide ? lbRef.current.keys() : undefined,
            limit: RESULTS_FETCHED,
            modifier: p.modifier,
            minImdb: features.imdb ? p.minImdb : undefined,
            minTmdb: p.minTmdb,
            region: watchRef.current.region,
            services: watchRef.current.onlyMine ? watchRef.current.services : undefined,
          }),
        });
        const json = await res.json();
        if (id !== requestId.current) return;
        if (!res.ok) throw new Error(json.error ?? "Something went wrong");
        setData(json);
        setHuntedKey(keyOf(p.picks));

        // Keep the URL shareable.
        const q = new URLSearchParams({ pack: keyOf(p.picks) });
        if (p.modifier.trim()) q.set("but", p.modifier.trim());
        if (p.minImdb) q.set("imdb", String(p.minImdb));
        if (p.minTmdb) q.set("tmdb", String(p.minTmdb));
        if (p.disabled.length) q.set("off", p.disabled.join(","));
        const need = p.required ?? requiredRef.current;
        if (need.length) q.set("need", need.join(","));
        window.history.replaceState(null, "", `?${q}`);
      } catch (e) {
        if (id === requestId.current) setError((e as Error).message);
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [features.imdb],
  );

  // Restore a shared hunt from the URL.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const ids = q.get("pack");
    if (!ids) return;
    const but = q.get("but") ?? "";
    const imdb = Number(q.get("imdb")) || 0;
    const tmdb = Number(q.get("tmdb")) || 0;
    const off = (q.get("off") ?? "").split(",").filter(Boolean);
    const need = (q.get("need") ?? "").split(",").filter(Boolean);
    setRequired(need);
    setModifier(but);
    setMinImdb(IMDB_OPTIONS.includes(imdb) ? imdb : 0);
    setMinTmdb(TMDB_OPTIONS.includes(tmdb) ? tmdb : 0);
    setDisabled(off);
    (async () => {
      try {
        const res = await fetch(`/api/movies?ids=${encodeURIComponent(ids)}`);
        const json = await res.json();
        if (!res.ok) throw new Error(json.error);
        const restored: Movie[] = json.results;
        setPicks(restored);
        hunt({ picks: restored, modifier: but, minImdb: imdb, minTmdb: tmdb, disabled: off, required: need }, { scroll: false });
      } catch {
        setError("Couldn't load that shared pack.");
      }
    })();
  }, [hunt]);

  function addPick(m: Movie) {
    setPicks((all) => (all.some((x) => x.id === m.id) || all.length >= MAX_PACK ? all : [...all, m]));
  }

  function removePick(id: number) {
    setPicks((all) => all.filter((p) => p.id !== id));
  }

  function startHunt() {
    // A new pack has new shared traits, so start with all of them switched on.
    const same = keyOf(picks) === huntedKey;
    const off = same ? disabled : [];
    const need = same ? required : [];
    setDisabled(off);
    setRequired(need);
    hunt({ picks, modifier, minImdb, minTmdb, disabled: off, required: need });
  }

  /** Tap cycles a trait: normal → must-have → ignored → normal. */
  function cycleTrait(id: string) {
    let need = required;
    let off = disabled;
    if (required.includes(id)) {
      need = required.filter((x) => x !== id);
      off = [...disabled, id];
    } else if (disabled.includes(id)) {
      off = disabled.filter((x) => x !== id);
    } else {
      need = [...required, id];
    }
    setRequired(need);
    setDisabled(off);
    hunt({ picks, modifier, minImdb, minTmdb, disabled: off, required: need }, { scroll: false });
  }

  const [swipeReset, setSwipeReset] = useState(0);
  const [swipeActive, setSwipeActive] = useState(false);
  const canStartOver = appMode === "swipe" ? swipeActive : appMode === "pack" && picks.length > 0;
  function newHunt() {
    if (appMode === "swipe") {
      setSwipeReset((n) => n + 1);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else startOver();
  }

  function startOver() {
    requestId.current++;
    setPicks([]);
    setModifier("");
    setMinImdb(0);
    setMinTmdb(0);
    setDisabled([]);
    setRequired([]);
    setData(null);
    setHuntedKey("");
    setError(null);
    setLoading(false);
    window.history.replaceState(null, "", window.location.pathname);
    window.scrollTo({ top: 0, behavior: "smooth" });
    setTimeout(() => searchRef.current?.focus(), 300);
  }

  async function trySamplePack(pack: SamplePack, { announce = false } = {}) {
    lastPack.current = pack.name;
    setLoadingPack(pack.name);
    setError(null);
    try {
      const found = await Promise.all(
        pack.movies.map(async ([title, year]) => {
          const res = await fetch(`/api/search?q=${encodeURIComponent(title)}`);
          const json = await res.json();
          if (!res.ok) throw new Error(json.error ?? "Search failed");
          const results: Movie[] = json.results;
          return results.find((m) => m.year === year) ?? results[0] ?? null;
        }),
      );
      const movies = found.filter((m): m is Movie => m !== null);
      if (announce) showToast(`${pack.name}: ${pack.blurb.toLowerCase()}`);
      setPicks(movies);
      setModifier("");
      setDisabled([]);
      setRequired([]);
      hunt({ picks: movies, modifier: "", minImdb, minTmdb, disabled: [], required: [] });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoadingPack(null);
    }
  }

  function shuffle() {
    trySamplePack(randomPack(lastPack.current), { announce: true });
  }

  function markSeen(r: Recommendation) {
    seenStore.add({ id: r.id, title: r.title });
    showToast(`Hid ${r.title}`, () => seenStore.remove(r.id));
  }

  async function share() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast("Link copied. Send it to your pack!");
    } catch {
      showToast("Couldn't copy. Copy the address bar instead.");
    }
  }

  const seenIds = new Set(seenStore.seen.map((m) => m.id));
  const visible = data ? data.results.filter((r) => !seenIds.has(r.id)).slice(0, RESULTS_SHOWN) : [];

  const filterButtons = (
    <div className="flex flex-wrap gap-2">
      <WatchButton
        prefs={watchPrefs}
        onClick={() => {
          watchAtOpen.current = JSON.stringify(watchPrefs);
          setWatchOpen(true);
        }}
      />
      <LetterboxdButton
        lb={lb}
        onClick={() => {
          lbAtOpen.current = JSON.stringify([lb.data.films.length, lb.data.feed.length, lb.data.hide, lb.data.importedAt]);
          setLbOpen(true);
        }}
      />
    </div>
  );

  const swipeCtx = {
    imdbEnabled: features.imdb,
    imdbOptions: IMDB_OPTIONS,
    region: watchPrefs.region,
    services: watchPrefs.onlyMine ? watchPrefs.services : undefined,
    myServices: watchPrefs.services,
    excludeIds: () => [
      ...seenStore.seen.slice(-MAX_EXCLUDE).map((m) => m.id),
      ...(lb.data.hide ? lb.feedIds : []),
    ],
    excludeTitles: () => (lb.data.hide ? lb.keys() : undefined),
    seenIds,
    rememberSeen: (r: Recommendation) => seenStore.add({ id: r.id, title: r.title }),
    onDetails: (r: Recommendation) => setSelected(r),
    onShare: async (text: string) => {
      try {
        await navigator.clipboard.writeText(`${text} ${window.location.href}`);
        showToast("Copied. Send it to your pack!");
      } catch {
        showToast("Couldn't copy. Copy the address bar instead.");
      }
    },
    filterButtons,
  };

  const huntLabel = loading ? "Hunting…" : stale || !data ? "Start the hunt" : "Hunt again";

  return (
    <div className="relative pb-28 sm:pb-0">
      {/* ---- Hero ------------------------------------------------------- */}
      <section className="relative isolate z-20">
        {/* The art is clipped in its own layer so the search dropdown can overflow the hero. */}
        <div className="absolute inset-0 -z-10 overflow-hidden">
          <NightScene className="absolute inset-0 h-full w-full opacity-50 sm:opacity-100" />
          <div className="absolute inset-0 bg-night-950/40 sm:bg-gradient-to-r sm:from-night-950/90 sm:via-night-950/50 sm:to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-night-950 to-transparent" />
        </div>

        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <header className="flex items-center justify-between py-5">
            <Link href="/" onClick={startOver} className="flex items-center gap-2.5" aria-label="Wolfpack Picks home">
              <WolfHead className="h-9 w-9" />
              <span className="font-display text-lg font-bold tracking-tight text-mist-50">
                Wolfpack <span className="text-amber-glow-400">Picks</span>
              </span>
            </Link>
            <div className="flex items-center gap-2">
              {canStartOver && (
                <button
                  onClick={newHunt}
                  className="inline-flex animate-fade-in items-center gap-1.5 rounded-full border border-white/15 px-3 py-1.5 text-sm font-semibold text-mist-200 transition hover:border-white/30 hover:text-mist-50 active:scale-95"
                >
                  <RestartGlyph className="h-4 w-4" /> New hunt
                </button>
              )}
              <Link
                href="/games"
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-glow-400/40 bg-amber-glow-400/10 px-3 py-1.5 text-sm font-semibold text-amber-glow-200 transition hover:bg-amber-glow-400/20"
              >
                <GamesGlyph className="h-4 w-4" /> Daily games
              </Link>
            </div>
          </header>

          <div
            className={`max-w-2xl transition-[padding] duration-500 ${
              picks.length ? "pb-10 pt-2 sm:pb-14 sm:pt-8" : "pb-12 pt-6 sm:pb-24 sm:pt-16"
            }`}
          >
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-amber-glow-400">Movie night, sorted</p>
            <h1 className="mt-3 font-display text-4xl font-bold leading-[1.02] tracking-tight text-mist-50 sm:text-6xl">
              Run with the pack.
            </h1>
            <p className="mt-4 max-w-xl text-base text-mist-300 sm:text-lg">
              {appMode === "swipe"
                ? "No movies needed. Pick a genre and swipe: want it, nope, or seen it and loved it. We learn your taste, then pick something you haven't swiped."
                : appMode === "letterboxd"
                  ? "Bring your Letterboxd. We pick one movie for tonight from your watchlist, or something new your favourite films point to, and never one you've logged."
                  : "Pick 2–5 movies you're in the mood for. We'll sniff out what they share and hunt down more like them."}
            </p>
            <div className="mt-6 sm:mt-8">
              <AppModes mode={appMode} onChange={setAppMode} />
            </div>
            {appMode === "pack" && (
              <div className="mt-4">
                <SearchBox
                  ref={searchRef}
                  onPick={addPick}
                  inPack={picks.map((p) => p.id)}
                  full={full}
                  placeholder={picks.length ? "Add another movie…" : "Search a movie you love…"}
                />
              </div>
            )}
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-6xl px-4 sm:px-6">
        {appMode === "letterboxd" ? (
          <LetterboxdPick ctx={swipeCtx} lb={lb} onImport={() => setLbOpen(true)} />
        ) : appMode === "swipe" ? (
          <SwipeMode ctx={swipeCtx} resetSignal={swipeReset} onActive={setSwipeActive} />
        ) : (
        <>
        {/* ---- Pack ------------------------------------------------------ */}
        <section aria-labelledby="pack-title">
          <div className="mb-4 flex items-baseline justify-between gap-3">
            <h2 id="pack-title" className="font-display text-2xl font-semibold text-mist-50">
              Your pack{" "}
              <span className="text-base font-normal text-mist-500">
                {picks.length}/{MAX_PACK}
              </span>
            </h2>
            <div className="flex items-center gap-3">
              {picks.length === 1 && (
                <p className="hidden text-sm text-mist-400 sm:block">Add one more to start hunting</p>
              )}
              <button
                onClick={shuffle}
                disabled={loadingPack !== null}
                title="Load a random ready-made pack"
                className="group inline-flex items-center gap-2 rounded-xl border border-white/10 px-3 py-1.5 text-sm text-mist-200 transition hover:border-amber-glow-400/50 hover:text-amber-glow-200 disabled:cursor-wait disabled:opacity-60"
              >
                <DiceIcon
                  className={`h-4 w-4 transition duration-500 group-hover:rotate-180 ${loadingPack ? "animate-spin" : ""}`}
                />
                {loadingPack ? "Shuffling…" : "Random pack"}
              </button>
            </div>
          </div>
          <div className="max-w-4xl">
            <Pack picks={picks} onRemove={removePick} onAddClick={() => searchRef.current?.focus()} />
          </div>
        </section>

        {/* ---- Onboarding ---------------------------------------------- */}
        {picks.length === 0 && !data && (
          <>
            <section aria-labelledby="samples-title" className="mt-12">
              <h2 id="samples-title" className="font-display text-xl font-semibold text-mist-50">
                Not sure where to start? <span className="text-mist-400">Borrow a pack, or hit Random pack.</span>
              </h2>
              <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {(showAllPacks ? SAMPLE_PACKS : SAMPLE_PACKS.slice(0, 6)).map((p) => (
                  <li key={p.name}>
                    <button
                      onClick={() => trySamplePack(p)}
                      disabled={loadingPack !== null}
                      className="group flex w-full items-center gap-4 rounded-2xl border border-white/[0.07] bg-night-850/70 p-4 text-left transition hover:border-amber-glow-400/40 hover:bg-night-800 disabled:cursor-wait"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-display font-semibold text-mist-50">{p.name}</div>
                        <div className="mt-0.5 text-xs text-mist-500">{p.blurb}</div>
                        <div className="mt-2 truncate text-sm text-mist-300">{p.movies.map(([t]) => t).join(" · ")}</div>
                      </div>
                      {loadingPack === p.name ? (
                        <span className="h-5 w-5 flex-none animate-spin rounded-full border-2 border-mist-500 border-t-amber-glow-400" />
                      ) : (
                        <ArrowRightIcon className="h-5 w-5 flex-none text-mist-500 transition group-hover:translate-x-0.5 group-hover:text-amber-glow-400" />
                      )}
                    </button>
                  </li>
                ))}
              </ul>
              <button
                onClick={() => setShowAllPacks((v) => !v)}
                className="mt-4 text-sm text-mist-400 underline-offset-4 transition hover:text-mist-100 hover:underline"
              >
                {showAllPacks ? "Show fewer packs" : `Show all ${SAMPLE_PACKS.length} packs`}
              </button>
            </section>

            <section aria-label="How it works" className="mt-12 grid gap-4 sm:grid-cols-3">
              {STEPS.map((s, i) => (
                <div key={s.title} className="rounded-2xl border border-white/[0.05] p-5">
                  <div className="flex items-center gap-2 text-amber-glow-400">
                    <PawPrint className="h-4 w-4" />
                    <span className="text-xs font-semibold uppercase tracking-[0.15em]">Step {i + 1}</span>
                  </div>
                  <h3 className="mt-2 font-display text-lg font-semibold text-mist-50">{s.title}</h3>
                  <p className="mt-1 text-sm text-mist-400">{s.text}</p>
                </div>
              ))}
            </section>
          </>
        )}

        {/* ---- Refine + hunt ------------------------------------------- */}
        {picks.length > 0 && (
          <section className="mt-8 animate-rise" aria-label="Refine your hunt">
            <Refine
              modifier={modifier}
              setModifier={setModifier}
              minImdb={minImdb}
              setMinImdb={setMinImdb}
              minTmdb={minTmdb}
              setMinTmdb={setMinTmdb}
              imdbEnabled={features.imdb}
              onSubmit={() => ready && startHunt()}
              extra={filterButtons}
            />
            <div className="mt-5 hidden items-center gap-4 sm:flex">
              <button
                onClick={startHunt}
                disabled={!ready || loading}
                className="group inline-flex items-center gap-2.5 rounded-2xl bg-amber-glow-400 px-7 py-3.5 font-display text-lg font-semibold text-night-950 shadow-lg shadow-amber-glow-500/20 transition hover:bg-amber-glow-300 hover:shadow-amber-glow-500/30 disabled:cursor-not-allowed disabled:bg-night-700 disabled:text-mist-500 disabled:shadow-none"
              >
                <PawPrint className="h-5 w-5 transition group-hover:rotate-12" />
                {huntLabel}
              </button>
              {!ready && <span className="text-sm text-mist-400">Add at least {MIN_PACK} movies.</span>}
              {stale && !loading && <span className="text-sm text-amber-glow-300/90">Your pack changed.</span>}
            </div>
          </section>
        )}

        {error && (
          <p role="alert" className="mt-6 rounded-2xl border border-red-500/20 bg-red-950/40 p-4 text-sm text-red-200">
            {error}
          </p>
        )}

        {/* ---- Results -------------------------------------------------- */}
        <section ref={resultsRef} className="scroll-mt-6" aria-live="polite" aria-busy={loading}>
          {(data || loading) && (
            <div className="mt-14 space-y-6">
              {stale && !loading && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-glow-400/30 bg-amber-glow-400/10 px-4 py-3 text-sm text-amber-glow-200">
                  Your pack changed since this hunt.
                  <button onClick={startHunt} disabled={!ready} className="font-semibold underline-offset-4 hover:underline">
                    Hunt again →
                  </button>
                </div>
              )}

              {data && <Traits
                  traits={data.traits}
                  summary={data.summary}
                  disabled={disabled}
                  required={required}
                  onToggle={cycleTrait}
                  busy={loading}
                />}

              <div>
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h2 className="font-display text-3xl font-bold text-mist-50">
                      {loading ? "On the trail…" : `Tracked down ${visible.length}`}
                    </h2>
                    {data && !loading && (data.understood.length > 0 || data.notUnderstood.length > 0) && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-sm">
                        {data.understood.map((u) => (
                          <span key={u} className="rounded-full bg-amber-glow-400/10 px-2.5 py-0.5 text-xs text-amber-glow-200 ring-1 ring-amber-glow-400/25">
                            {u}
                          </span>
                        ))}
                        {data.notUnderstood.length > 0 && (
                          <span className="text-xs text-mist-500">
                            Skipped {data.notUnderstood.map((p) => `“${p}”`).join(", ")} (not understood)
                          </span>
                        )}
                      </div>
                    )}
                    {data && !loading && data.notes.map((n) => (
                      <p key={n} className="mt-1 text-sm text-mist-500">
                        {n}
                      </p>
                    ))}
                  </div>
                  {data && !loading && visible.length > 0 && (
                    <button
                      onClick={share}
                      className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-3.5 py-2 text-sm text-mist-200 transition hover:border-white/25 hover:text-mist-50"
                    >
                      <ShareIcon className="h-4 w-4" /> Share this hunt
                    </button>
                  )}
                </div>

                <div className={`mt-6 transition-opacity ${loading && data ? "opacity-40" : ""}`}>
                  {loading && <LoadingTrail />}
                  {loading && !data && <ResultsSkeleton />}
                  {data && visible.length === 0 && !loading && (
                    <EmptyTrail hasFilters={Boolean(modifier.trim() || minImdb || minTmdb)} />
                  )}
                  {data && visible.length > 0 && (
                    <ul className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 lg:grid-cols-4">
                      {visible.map((r, i) => (
                        <ResultCard
                          key={r.id}
                          r={r}
                          index={i}
                          onOpen={() => setSelected(r)}
                          onSeen={() => markSeen(r)}
                          myServices={watchPrefs.services}
                        />
                      ))}
                    </ul>
                  )}
                  {data && !loading && (
                    <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-5 text-sm text-mist-500">
                      <span>
                        {seenStore.seen.length
                          ? `${seenStore.seen.length} movie${seenStore.seen.length === 1 ? "" : "s"} marked “seen it” on this device. They're left out of every hunt.`
                          : "Seen one already? Tap “Seen it” on a poster to swap it for another."}
                        {!lb.connected && (
                          <>
                            {" "}
                            <button
                              onClick={() => {
                                lbAtOpen.current = JSON.stringify([0, 0, lb.data.hide, null]);
                                setLbOpen(true);
                              }}
                              className="text-mist-300 underline-offset-4 hover:underline"
                            >
                              Or import your Letterboxd history.
                            </button>
                          </>
                        )}
                        {visible.length < RESULTS_SHOWN && data.results.length >= RESULTS_FETCHED && (
                          <>
                            {" "}
                            <button onClick={startHunt} className="text-mist-300 underline-offset-4 hover:underline">
                              Hunt again for more
                            </button>
                          </>
                        )}
                      </span>
                      {seenStore.seen.length > 0 && (
                        <button
                          onClick={() => {
                            const backup = seenStore.seen;
                            seenStore.clear();
                            showToast("Cleared your seen list", () => backup.forEach((m) => seenStore.add(m)));
                          }}
                          className="text-mist-400 underline-offset-4 hover:text-mist-100 hover:underline"
                        >
                          Clear list
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>
        </>
        )}
      </main>

      <footer className="mx-auto mt-24 max-w-6xl border-t border-white/[0.06] px-4 py-8 text-xs text-mist-500 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <WolfHead className="h-5 w-5 opacity-70" /> Wolfpack Picks
          </span>
          <span>
            Movie data from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.
            {features.imdb ? " IMDb ratings via OMDb." : ""}
          </span>
        </div>
      </footer>

      {/* ---- Mobile action bar ------------------------------------------ */}
      {appMode === "pack" && picks.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-night-900/90 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-md sm:hidden">
          <div className="flex items-center gap-3">
            <div className="flex -space-x-2">
              {picks.map((p) =>
                p.poster ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={p.id} src={p.poster} alt="" className="h-9 w-6 rounded object-cover ring-2 ring-night-900" />
                ) : (
                  <span key={p.id} className="h-9 w-6 rounded bg-night-700 ring-2 ring-night-900" />
                ),
              )}
            </div>
            <span className="flex-1 text-sm text-mist-300">
              {ready ? `${picks.length} in your pack` : `Add ${MIN_PACK - picks.length} more`}
            </span>
            <button
              onClick={startHunt}
              disabled={!ready || loading}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-glow-400 px-4 py-2.5 font-display font-semibold text-night-950 disabled:bg-night-700 disabled:text-mist-500"
            >
              <PawPrint className="h-4 w-4" />
              {loading ? "Hunting…" : "Hunt"}
            </button>
          </div>
        </div>
      )}

      {selected && (
        <MovieDrawer
          r={selected}
          onClose={() => setSelected(null)}
          inPack={picks.some((p) => p.id === selected.id)}
          myServices={watchPrefs.services}
          region={watchPrefs.region}
          onSeen={() => {
            markSeen(selected);
            setSelected(null);
          }}
          packFull={full}
          onAddToPack={() => {
            const movie = { id: selected.id, title: selected.title, year: selected.year, poster: selected.poster };
            if (picks.length >= MAX_PACK || picks.some((p) => p.id === movie.id)) return;
            const next = [...picks, movie];
            setPicks(next);
            // A new pack has new shared traits, so start fresh.
            setDisabled([]);
            setRequired([]);
            setSelected(null);
            if (appMode !== "pack") setAppMode("pack");
            if (next.length >= MIN_PACK) {
              showToast(`${selected.title} joined your pack. Hunting…`);
              hunt({ picks: next, modifier, minImdb, minTmdb, disabled: [], required: [] });
            } else {
              showToast(`${selected.title} joined your pack. Add one more to hunt.`);
            }
          }}
        />
      )}

      {watchOpen && (
        <WatchSettings
          prefs={watchPrefs}
          onChange={setWatchPrefs}
          onClose={() => {
            setWatchOpen(false);
            // Re-run the current hunt if the settings that affect results changed.
            if (data && !stale && JSON.stringify(watchRef.current) !== watchAtOpen.current) {
              hunt({ picks, modifier, minImdb, minTmdb, disabled }, { scroll: false });
            }
          }}
        />
      )}

      {lbOpen && (
        <LetterboxdImport
          lb={lb}
          onClose={() => {
            setLbOpen(false);
            const now = JSON.stringify([
              lbRef.current.data.films.length,
              lbRef.current.data.feed.length,
              lbRef.current.data.hide,
              lbRef.current.data.importedAt,
            ]);
            if (data && !stale && now !== lbAtOpen.current) {
              hunt({ picks, modifier, minImdb, minTmdb, disabled }, { scroll: false });
            }
          }}
        />
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 animate-rise rounded-full border border-white/10 bg-night-800/95 px-4 py-2 text-sm text-mist-100 shadow-xl backdrop-blur sm:bottom-8"
        >
          {toast.msg}
          {toast.undo && (
            <button
              onClick={() => {
                toast.undo?.();
                setToast(null);
              }}
              className="ml-3 font-semibold text-amber-glow-300 hover:text-amber-glow-200"
            >
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}
