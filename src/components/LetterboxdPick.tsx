"use client";

/* eslint-disable @next/next/no-img-element -- TMDB images */

import { useMemo, useState } from "react";
import { BookmarkGlyph, HeartGlyph, RestartGlyph, TimerGlyph } from "./glyphs";
import { DiceIcon, EyeOffIcon, PlayIcon } from "./icons";
import type { useLetterboxd } from "./letterboxd";
import { ERA_CHOICES, GENRE_CHOICES, type SwipeContext } from "./SwipeMode";
import type { Recommendation } from "./types";

type Lb = ReturnType<typeof useLetterboxd>;

/** What we send about their ratings: their best 80, worst 20 and their overall average. */
function ratingSample<T extends { rating: number; liked?: boolean }>(films: T[]) {
  const sorted = [...films].sort((a, b) => b.rating + (b.liked ? 0.3 : 0) - (a.rating + (a.liked ? 0.3 : 0)));
  const mean = films.reduce((a, f) => a + f.rating, 0) / Math.max(1, films.length);
  const best = sorted.slice(0, 80);
  const worst = sorted.slice(80).slice(-20);
  return { rated: [...best, ...worst], meanRating: Math.round(mean * 100) / 100 };
}
type Source = "watchlist" | "new";

const LENGTHS: { id: number; label: string }[] = [
  { id: 0, label: "Any length" },
  { id: 120, label: "Under 2 hours" },
  { id: 100, label: "Under 100 min" },
];

const LOADING_LINES: Record<Source, string[]> = {
  watchlist: ["Digging through your watchlist…", "Checking runtimes and services…", "Weighing it against your ratings…"],
  new: ["Reading your five-star films…", "Asking your favourites for advice…", "Ruling out what you've seen…"],
};

/** The three Letterboxd dots, used as this mode's mark. */
function Dots({ className = "", pulse = false }: { className?: string; pulse?: boolean }) {
  return (
    <span aria-hidden="true" className={`inline-flex gap-1 ${className}`}>
      {["#ff8000", "#00e054", "#40bcf4"].map((c, i) => (
        <span
          key={c}
          className={`h-2.5 w-2.5 rounded-full ${pulse ? "animate-bounce" : ""}`}
          style={{ background: c, animationDelay: pulse ? `${i * 120}ms` : undefined }}
        />
      ))}
    </span>
  );
}

function chip(on: boolean) {
  return `inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition active:scale-95 ${
    on ? "border-amber-glow-400/70 bg-amber-glow-400/15 text-amber-glow-200" : "border-white/10 text-mist-300 hover:border-white/25 hover:text-mist-50"
  }`;
}

const runtime = (m: number | null) => (m ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m` : null);

export function LetterboxdPick({ ctx, lb, onImport }: { ctx: SwipeContext; lb: Lb; onImport: () => void }) {
  const ratings = useMemo(() => lb.data.ratings ?? [], [lb.data.ratings]);
  const watchlist = useMemo(() => lb.data.watchlist ?? [], [lb.data.watchlist]);
  const meanStars = ratings.length ? ratings.reduce((a, r) => a + r.rating, 0) / ratings.length : 0;
  const lovedCount = ratings.filter((r) => r.rating > meanStars || r.liked).length;
  const [source, setSource] = useState<Source | null>(null); // null: watchlist if there is one
  const [genres, setGenres] = useState<number[]>([]);
  const [era, setEra] = useState<(typeof ERA_CHOICES)[number]["id"]>("");
  const [maxRuntime, setMaxRuntime] = useState(0);
  const [loading, setLoading] = useState(false);
  const [line, setLine] = useState(0);
  const [result, setResult] = useState<{ pick: Recommendation; alternates: Recommendation[] } | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  /** Everything put on screen this visit (pick and runners-up): never shown twice. */
  const [shown, setShown] = useState<number[]>([]);
  /** Shown films the viewer moved past since the filters last changed: mild "not this" feedback. */
  const [passed, setPassed] = useState<{ key: string; ids: number[] }>({ key: "", ids: [] });
  const [seenNow, setSeenNow] = useState<number[]>([]);
  const [revealKey, setRevealKey] = useState(0);

  const hasExport = lb.data.films.length > 0 || watchlist.length > 0;
  const hasExtras = ratings.length > 0 || watchlist.length > 0;
  const wanted: Source = source ?? (watchlist.length ? "watchlist" : "new");
  const src: Source = wanted === "watchlist" && !watchlist.length ? "new" : wanted === "new" && !lovedCount ? "watchlist" : wanted;

  const filterKey = JSON.stringify([src, genres, era, maxRuntime]);

  /**
   * Every pick skips what's already been shown. Moving past a result (Pick again / Pick a new one)
   * also tells the server what you passed on, so the next batch leans away from what they shared.
   * Changing a filter starts that feedback over; "Seen it" films aren't counted as passed.
   */
  async function pick(opts: { seen?: number } = {}) {
    setLoading(true);
    setError(null);
    setNotes([]);
    setLine(0);
    const ticker = setInterval(() => setLine((l) => l + 1), 1400);
    const onScreen = result ? [result.pick.id, ...result.alternates.map((a) => a.id)] : [];
    const seen = opts.seen !== undefined ? [...seenNow, opts.seen] : seenNow;
    if (opts.seen !== undefined) setSeenNow(seen);
    const prevPassed = passed.key === filterKey ? passed.ids : [];
    const nowPassed = [...new Set([...prevPassed, ...onScreen])].filter((id) => !seen.includes(id));
    setPassed({ key: filterKey, ids: nowPassed });
    try {
      const res = await fetch("/api/lbpick", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          source: src,
          watchlist: watchlist.map((w) => ({ title: w.title, year: w.year, added: w.added })),
          ...(() => {
            const { rated, meanRating } = ratingSample(ratings);
            return { rated: rated.map((r) => ({ title: r.title, year: r.year, rating: r.rating, liked: r.liked, date: r.date })), meanRating };
          })(),
          genres,
          era: era || undefined,
          maxRuntime: maxRuntime || undefined,
          region: ctx.region,
          services: ctx.services,
          exclude: [...new Set([...ctx.excludeIds(), ...shown, ...seen])],
          passed: nowPassed,
          // Always leave out what they've logged, even if "hide watched" is off elsewhere.
          excludeTitles: lb.keys(),
          seed: Math.floor(Math.random() * 2 ** 31),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Something went wrong");
      setNotes(json.notes ?? []);
      if (json.pick) {
        const r = { pick: json.pick as Recommendation, alternates: (json.alternates ?? []) as Recommendation[] };
        setResult(r);
        setShown((s) => [...new Set([...s, r.pick.id, ...r.alternates.map((a) => a.id)])]);
        setRevealKey((k) => k + 1);
      } else setResult(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      clearInterval(ticker);
      setLoading(false);
    }
  }

  function startFresh() {
    setShown([]);
    setPassed({ key: "", ids: [] });
    setSeenNow([]);
    setNotes([]);
  }

  function promote(alt: Recommendation) {
    if (!result) return;
    setResult({ pick: alt, alternates: [result.pick, ...result.alternates.filter((a) => a.id !== alt.id)] });
    setRevealKey((k) => k + 1);
  }

  /* ---------- Not imported yet ---------- */
  if (!hasExport || !hasExtras) {
    return (
      <section className="animate-rise rounded-3xl border border-white/[0.07] bg-night-850/70 p-6 sm:p-8">
        <Dots />
        <h2 className="mt-3 font-display text-3xl font-semibold text-mist-50">Let your Letterboxd choose</h2>
        <p className="mt-2 max-w-xl text-mist-300">
          {hasExport
            ? "Your earlier import only kept the films you've watched. Import it again so we can read your ratings and watchlist too."
            : "Import your Letterboxd data once. We read your watchlist and star ratings right here in your browser, then pick one movie for tonight."}
        </p>
        <ol className="mt-5 grid gap-3 sm:grid-cols-3">
          {[
            ["From your watchlist", "The film you saved and keep putting off, matched to your mood tonight."],
            ["Or something new", "Films your five-star favourites point to that you haven't logged."],
            ["Never one you've seen", "Everything in your diary is ruled out automatically."],
          ].map(([t, b], i) => (
            <li key={t} className="animate-card-in rounded-2xl border border-white/[0.06] bg-night-900/60 p-4" style={{ animationDelay: `${i * 90}ms` }}>
              <div className="font-display font-semibold text-mist-50">{t}</div>
              <div className="mt-1 text-sm text-mist-400">{b}</div>
            </li>
          ))}
        </ol>
        <button
          onClick={onImport}
          className="mt-6 inline-flex items-center gap-3 rounded-2xl bg-amber-glow-400 px-6 py-3 font-display text-lg font-semibold text-night-950 shadow-lg shadow-amber-glow-400/20 transition hover:bg-amber-glow-300 active:scale-[0.98]"
        >
          {hasExport ? "Re-import my Letterboxd data" : "Import my Letterboxd data"}
        </button>
      </section>
    );
  }

  /* ---------- Setup + result ---------- */
  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-white/[0.07] bg-night-850/70 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-semibold text-mist-50">What are we watching tonight?</h2>
            <p className="mt-1 text-sm text-mist-400">
              Picked from your Letterboxd: {lb.data.films.length.toLocaleString()} watched, {ratings.length.toLocaleString()} rated or liked,{" "}
              {watchlist.length.toLocaleString()} on your watchlist.
            </p>
          </div>
          <button onClick={onImport} className="text-sm text-mist-400 underline-offset-4 hover:text-mist-100 hover:underline">
            Update import
          </button>
        </div>

        <div className="mt-5 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Pick from">
          {(
            [
              ["watchlist", BookmarkGlyph, "From my watchlist", watchlist.length ? `${watchlist.length.toLocaleString()} films you saved` : "Nothing on your watchlist"],
              ["new", HeartGlyph, "Something new", lovedCount ? `Based on ${lovedCount.toLocaleString()} films you rated above your average` : "Needs ratings in your export"],
            ] as const
          ).map(([id, Icon, title, sub]) => {
            const disabled = id === "watchlist" ? !watchlist.length : !lovedCount;
            const on = src === id;
            return (
              <button
                key={id}
                role="radio"
                aria-checked={on}
                disabled={disabled}
                onClick={() => setSource(id)}
                className={`flex items-center gap-3 rounded-2xl border px-4 py-3 text-left transition disabled:cursor-not-allowed disabled:opacity-40 ${
                  on ? "border-amber-glow-400/70 bg-amber-glow-400/10" : "border-white/10 hover:border-white/25"
                }`}
              >
                <span className={`flex h-10 w-10 flex-none items-center justify-center rounded-xl ${on ? "bg-amber-glow-400/15 text-amber-glow-300" : "bg-night-700 text-mist-300"}`}>
                  <Icon className="h-5 w-5" />
                </span>
                <span>
                  <span className="block font-display font-semibold text-mist-50">{title}</span>
                  <span className="block text-xs text-mist-400">{sub}</span>
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Genres">
          <button onClick={() => setGenres([])} aria-pressed={!genres.length} className={chip(!genres.length)}>
            <DiceIcon className="h-4 w-4" strokeWidth={1.6} /> Any genre
          </button>
          {GENRE_CHOICES.map((g) => {
            const on = genres.includes(g.id);
            return (
              <button
                key={g.id}
                aria-pressed={on}
                onClick={() => setGenres((gs) => (gs.includes(g.id) ? gs.filter((x) => x !== g.id) : [...gs, g.id].slice(-2)))}
                className={chip(on)}
              >
                <g.Icon className="h-4 w-4" /> {g.name}
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="flex flex-wrap gap-1" role="group" aria-label="Length">
            <TimerGlyph className="mr-1 h-4 w-4 self-center text-mist-500" />
            {LENGTHS.map((l) => (
              <button
                key={l.id}
                aria-pressed={maxRuntime === l.id}
                onClick={() => setMaxRuntime(l.id)}
                className={`rounded-full px-3 py-1 text-sm transition ${maxRuntime === l.id ? "bg-mist-50 font-semibold text-night-950" : "text-mist-400 hover:text-mist-100"}`}
              >
                {l.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Era">
            {ERA_CHOICES.map((e) => (
              <button
                key={e.id}
                aria-pressed={era === e.id}
                onClick={() => setEra(e.id)}
                className={`rounded-full px-3 py-1 text-sm transition ${era === e.id ? "bg-mist-50 font-semibold text-night-950" : "text-mist-400 hover:text-mist-100"}`}
              >
                {e.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2 border-t border-white/[0.06] pt-5">{ctx.filterButtons}</div>

        <button
          onClick={() => pick()}
          disabled={loading}
          className="mt-5 inline-flex items-center gap-3 rounded-2xl bg-amber-glow-400 px-6 py-3 font-display text-lg font-semibold text-night-950 shadow-lg shadow-amber-glow-400/20 transition hover:bg-amber-glow-300 active:scale-[0.98] disabled:opacity-70"
        >
          <Dots className="[&>span]:ring-1 [&>span]:ring-night-950/40" />
          {result ? "Pick a new one" : "Pick my movie"}
        </button>
      </section>

      {/* ---------- Result ---------- */}
      {loading && (
        <div className="flex animate-fade-in flex-col items-center gap-4 py-16 text-center">
          <Dots pulse className="scale-150" />
          <p key={line} className="animate-fade-in text-mist-300">
            {LOADING_LINES[src][line % LOADING_LINES[src].length]}
          </p>
        </div>
      )}

      {!loading && error && <p className="rounded-2xl border border-red-400/30 bg-red-500/10 p-4 text-red-200">{error}</p>}
      {!loading && !result && notes.length > 0 && (
        <div className="rounded-2xl border border-white/10 bg-night-850 p-5 text-mist-300">
          {notes.map((n) => (
            <p key={n}>{n}</p>
          ))}
          {shown.length > 0 && (
            <p className="mt-3 text-sm text-mist-400">
              You&apos;ve passed on {shown.length} film{shown.length === 1 ? "" : "s"} so far, and those are skipped.{" "}
              <button onClick={startFresh} className="font-semibold text-amber-glow-300 underline-offset-4 hover:underline">
                Let them back in
              </button>
            </p>
          )}
        </div>
      )}

      {!loading && result && (
        <section key={revealKey} aria-live="polite" className="animate-rise">
          <p className="mb-3 text-sm font-semibold uppercase tracking-[0.2em] text-amber-glow-400">Tonight&apos;s pick</p>
          <article className="relative overflow-hidden rounded-3xl border border-white/10 bg-night-900">
            {result.pick.backdrop && (
              <img src={result.pick.backdrop} alt="" className="absolute inset-0 h-full w-full animate-fade-in object-cover opacity-30" />
            )}
            <div className="absolute inset-0 bg-gradient-to-r from-night-950 via-night-950/85 to-night-950/40" />
            <div className="relative flex flex-col gap-6 p-5 sm:flex-row sm:p-8">
              {result.pick.poster && (
                <img
                  src={result.pick.poster}
                  alt=""
                  className="w-40 flex-none animate-flip-in self-center rounded-2xl shadow-2xl shadow-black/60 ring-1 ring-white/10 sm:w-52 sm:self-start"
                />
              )}
              <div className="min-w-0 flex-1">
                <h3 className="font-display text-4xl font-bold leading-tight text-mist-50">{result.pick.title}</h3>
                <p className="mt-1 text-mist-400">
                  {[result.pick.year, runtime(result.pick.runtime), result.pick.genres.slice(0, 3).join(" · ")].filter(Boolean).join(" · ")}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
                  {result.pick.imdbRating !== null && (
                    <span className="rounded-md bg-[#f5c518] px-1.5 py-0.5 font-bold text-black">IMDb {result.pick.imdbRating.toFixed(1)}</span>
                  )}
                  {result.pick.tmdbRating !== null && <span className="text-mist-300">TMDB {result.pick.tmdbRating.toFixed(1)}</span>}
                </div>

                <ul className="mt-4 space-y-2">
                  {result.pick.reasons.map((r, i) => {
                    const Icon = r.startsWith("Because") ? HeartGlyph : BookmarkGlyph;
                    return (
                      <li key={r} className="flex animate-fade-in items-start gap-2.5 text-mist-100" style={{ animationDelay: `${300 + i * 150}ms` }}>
                        <Icon className="mt-0.5 h-[18px] w-[18px] flex-none text-amber-glow-300" />
                        <span>{r}</span>
                      </li>
                    );
                  })}
                </ul>

                {result.pick.overview && <p className="mt-4 line-clamp-4 max-w-2xl text-sm leading-relaxed text-mist-300">{result.pick.overview}</p>}

                {(result.pick.watch?.stream.length ?? 0) > 0 && (
                  <div className="mt-4 flex flex-wrap items-center gap-2 text-sm text-mist-400">
                    Stream on
                    {result.pick.watch!.stream.slice(0, 4).map((p) => (
                      <span key={p.id} className="inline-flex items-center gap-1.5 rounded-full bg-white/5 py-0.5 pl-0.5 pr-2.5 text-mist-100 ring-1 ring-white/10">
                        {p.logo && <img src={p.logo} alt="" className="h-5 w-5 rounded-full" />}
                        {p.name}
                      </span>
                    ))}
                  </div>
                )}

                <div className="mt-6 flex flex-wrap gap-2">
                  {result.pick.trailerUrl && (
                    <a
                      href={result.pick.trailerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 rounded-xl bg-mist-50 px-4 py-2.5 text-sm font-semibold text-night-950 transition hover:bg-white active:scale-95"
                    >
                      <PlayIcon className="h-4 w-4" /> Trailer
                    </a>
                  )}
                  <button
                    onClick={() => pick()}
                    className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-4 py-2.5 text-sm font-semibold text-mist-100 transition hover:border-white/30 active:scale-95"
                  >
                    <RestartGlyph className="h-4 w-4" /> Pick again
                  </button>
                  <button
                    onClick={() => {
                      ctx.rememberSeen(result.pick);
                      pick({ seen: result.pick.id });
                    }}
                    className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-4 py-2.5 text-sm text-mist-300 transition hover:border-white/30 hover:text-mist-100 active:scale-95"
                  >
                    <EyeOffIcon className="h-4 w-4" /> Seen it
                  </button>
                  <button
                    onClick={() => ctx.onDetails(result.pick)}
                    className="rounded-xl px-3 py-2.5 text-sm text-mist-400 underline-offset-4 transition hover:text-mist-100 hover:underline"
                  >
                    More info
                  </button>
                  {result.pick.letterboxdUrl && (
                    <a
                      href={result.pick.letterboxdUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm text-mist-400 transition hover:text-mist-100"
                    >
                      <Dots className="scale-75" /> Letterboxd
                    </a>
                  )}
                </div>
              </div>
            </div>
          </article>

          {result.alternates.length > 0 && (
            <div className="mt-6">
              <p className="text-sm text-mist-400">
                Not feeling it? Close runners-up. Or hit Pick again: we&apos;ll skip all four and lean away from what they share.
              </p>
              <div className="mt-3 grid grid-cols-3 gap-3 sm:max-w-xl">
                {result.alternates.map((a, i) => (
                  <button
                    key={a.id}
                    onClick={() => promote(a)}
                    className="group animate-card-in text-left"
                    style={{ animationDelay: `${400 + i * 90}ms` }}
                  >
                    <div className="aspect-[2/3] overflow-hidden rounded-xl bg-night-800 ring-1 ring-white/10 transition group-hover:-translate-y-1 group-hover:ring-amber-glow-400/50">
                      {a.poster && <img src={a.poster} alt="" className="h-full w-full object-cover" />}
                    </div>
                    <div className="mt-1.5 line-clamp-1 text-sm font-medium text-mist-100">{a.title}</div>
                    <div className="text-xs text-mist-500">{a.year}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
