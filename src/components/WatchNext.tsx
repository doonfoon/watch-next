"use client";

/* eslint-disable @next/next/no-img-element -- TMDB posters are already sized by the CDN */

import { useCallback, useEffect, useRef, useState } from "react";

interface Movie {
  id: number;
  title: string;
  year: string | null;
  poster: string | null;
}

type TraitCategory = "genre" | "keyword" | "director" | "writer" | "cast" | "era" | "language";

interface Trait {
  id: string;
  category: TraitCategory;
  label: string;
  count: number;
  total: number;
  movies: string[];
}

interface Recommendation {
  id: number;
  title: string;
  year: string | null;
  poster: string | null;
  overview: string;
  tmdbRating: number | null;
  imdbRating: number | null;
  imdbUrl: string | null;
  letterboxdUrl: string;
  score: number;
  matched: string[];
  reasons: string[];
  aiReason: string | null;
}

interface Response {
  traits: Trait[];
  results: Recommendation[];
  notes: string[];
  understood: string[];
  notUnderstood: string[];
}

const MIN_PICKS = 2;
const MAX_PICKS = 5;
const SUGGESTED_PICKS = 3;
const IMDB_OPTIONS = [0, 6, 6.5, 7, 7.5, 8, 8.5];
const TMDB_OPTIONS = [0, 6, 6.5, 7, 7.5, 8];
const MODIFIER_EXAMPLES = [
  "funnier",
  "darker",
  "shorter",
  "more recent",
  "older",
  "less violent",
  "not in English",
  "hidden gems",
];

const CATEGORY_LABEL: Record<TraitCategory, string> = {
  genre: "Genre",
  keyword: "Vibe & themes",
  director: "Director",
  writer: "Writer",
  cast: "Cast",
  era: "Era",
  language: "Language",
};
const CATEGORY_ORDER: TraitCategory[] = ["genre", "keyword", "director", "writer", "cast", "era", "language"];

export default function WatchNext({ features }: { features: { ai: boolean; imdb: boolean } }) {
  const [picks, setPicks] = useState<Movie[]>([]);
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<Movie[]>([]);
  const [open, setOpen] = useState(false);
  const [modifier, setModifier] = useState("");
  const [minImdb, setMinImdb] = useState(0);
  const [minTmdb, setMinTmdb] = useState(0);
  const [disabled, setDisabled] = useState<string[]>([]);
  const [data, setData] = useState<Response | null>(null);
  const [searchedPicks, setSearchedPicks] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const searchId = useRef(0);
  const requestId = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const modifierRef = useRef<HTMLInputElement>(null);

  const pickKey = picks.map((p) => p.id).join(",");
  const stale = data !== null && pickKey !== searchedPicks;

  // Debounced search-as-you-type.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setSuggestions([]);
      return;
    }
    const id = ++searchId.current;
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
        const json = await res.json();
        if (id !== searchId.current) return;
        if (!res.ok) throw new Error(json.error ?? "Search failed");
        setSuggestions(json.results);
        setOpen(true);
      } catch (e) {
        if (id === searchId.current) setError((e as Error).message);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  function addPick(m: Movie) {
    setPicks((all) => (all.some((x) => x.id === m.id) || all.length >= MAX_PICKS ? all : [...all, m]));
    setQuery("");
    setSuggestions([]);
    setOpen(false);
  }

  function removePick(id: number) {
    setPicks((all) => all.filter((p) => p.id !== id));
    inputRef.current?.focus();
  }

  function startOver() {
    setPicks([]);
    setModifier("");
    setDisabled([]);
    setData(null);
    setError(null);
    inputRef.current?.focus();
  }

  const run = useCallback(
    async (disabledTraits: string[]) => {
      const id = ++requestId.current;
      setLoading(true);
      setError(null);
      try {
        const res = await fetch("/api/recommend", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            movies: picks.map((p) => p.id),
            disabledTraits,
            modifier,
            minImdb: features.imdb ? minImdb : undefined,
            minTmdb,
          }),
        });
        const json = await res.json();
        if (id !== requestId.current) return;
        if (!res.ok) throw new Error(json.error ?? "Something went wrong");
        setData(json);
        setSearchedPicks(picks.map((p) => p.id).join(","));
      } catch (e) {
        if (id === requestId.current) setError((e as Error).message);
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [picks, modifier, minImdb, minTmdb, features],
  );

  function findMovies() {
    // New picks mean new shared traits, so start with all of them switched on.
    const next = pickKey === searchedPicks ? disabled : [];
    setDisabled(next);
    run(next);
  }

  function toggleTrait(id: string) {
    const next = disabled.includes(id) ? disabled.filter((x) => x !== id) : [...disabled, id];
    setDisabled(next);
    run(next);
  }

  const slots = Math.max(SUGGESTED_PICKS, Math.min(MAX_PICKS, picks.length + 1));

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <header className="mb-8">
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
          watch<span className="text-amber-400">next</span>
        </h1>
        <p className="mt-2 max-w-xl text-zinc-400">
          Pick 2 or more movies you&apos;re in the mood for. We&apos;ll work out what they have in common and find more
          like that.
        </p>
      </header>

      {/* Picks */}
      <section>
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
          {Array.from({ length: slots }, (_, i) => {
            const p = picks[i];
            if (!p) {
              return (
                <button
                  key={`empty-${i}`}
                  onClick={() => inputRef.current?.focus()}
                  className="flex aspect-[2/3] items-center justify-center rounded-xl border-2 border-dashed border-zinc-800 text-sm text-zinc-600 hover:border-zinc-600 hover:text-zinc-400"
                >
                  {i < MIN_PICKS ? `Movie ${i + 1}` : "+ optional"}
                </button>
              );
            }
            return (
              <div key={p.id} className="group relative aspect-[2/3] overflow-hidden rounded-xl bg-zinc-800">
                {p.poster ? (
                  <img src={p.poster.replace("/w92/", "/w342/")} alt="" className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full items-center justify-center p-2 text-center text-sm">{p.title}</div>
                )}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent p-2 pt-8 text-xs">
                  {p.title} {p.year && <span className="text-zinc-400">({p.year})</span>}
                </div>
                <button
                  onClick={() => removePick(p.id)}
                  aria-label={`Remove ${p.title}`}
                  className="absolute right-1.5 top-1.5 rounded-full bg-black/70 px-2 py-0.5 text-xs text-zinc-200 hover:bg-black"
                >
                  ✕ swap
                </button>
              </div>
            );
          })}
        </div>

        {picks.length < MAX_PICKS && (
          <div className="relative mt-4">
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => suggestions.length && setOpen(true)}
              onBlur={() => setTimeout(() => setOpen(false), 150)}
              onKeyDown={(e) => e.key === "Enter" && suggestions[0] && addPick(suggestions[0])}
              placeholder={picks.length === 0 ? "Search for a movie…" : "Add another movie…"}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-lg outline-none placeholder:text-zinc-500 focus:border-amber-400"
            />
            {open && suggestions.length > 0 && (
              <ul className="absolute z-10 mt-2 max-h-96 w-full overflow-auto rounded-xl border border-zinc-700 bg-zinc-900 shadow-2xl">
                {suggestions.map((s) => (
                  <li key={s.id}>
                    <button
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => addPick(s)}
                      className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-zinc-800"
                    >
                      {s.poster ? (
                        <img src={s.poster} alt="" className="h-12 w-8 rounded object-cover" />
                      ) : (
                        <div className="h-12 w-8 rounded bg-zinc-800" />
                      )}
                      <span>
                        {s.title} {s.year && <span className="text-zinc-500">({s.year})</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* Refine */}
      <section className="mt-6 grid gap-4 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 sm:grid-cols-[1fr_auto]">
        <div>
          <label className="block text-sm text-zinc-300" htmlFor="modifier">
            Like these, but… <span className="text-zinc-500">(optional)</span>
          </label>
          <input
            ref={modifierRef}
            id="modifier"
            value={modifier}
            maxLength={200}
            onChange={(e) => setModifier(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && picks.length >= MIN_PICKS && findMovies()}
            placeholder="e.g. shorter, more recent, not like Tenet"
            className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 outline-none placeholder:text-zinc-500 focus:border-amber-400"
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {MODIFIER_EXAMPLES.map((ex) => (
              <button
                key={ex}
                onClick={() => setModifier((m) => (m ? `${m}, ${ex}` : ex))}
                className="rounded-full border border-zinc-800 px-2.5 py-0.5 text-xs text-zinc-400 hover:border-zinc-600 hover:text-zinc-200"
              >
                + {ex}
              </button>
            ))}
            <button
              onClick={() => {
                setModifier((m) => (m ? `${m}, not like ` : "not like "));
                modifierRef.current?.focus();
              }}
              className="rounded-full border border-zinc-800 px-2.5 py-0.5 text-xs text-zinc-400 hover:border-zinc-600 hover:text-zinc-200"
            >
              + not like…
            </button>
          </div>
        </div>
        <div className="flex gap-3 text-sm">
          <label className="block">
            <span className="text-zinc-300">Min IMDb</span>
            <select
              value={minImdb}
              disabled={!features.imdb}
              title={features.imdb ? undefined : "Needs an OMDb API key on the server"}
              onChange={(e) => setMinImdb(Number(e.target.value))}
              className="mt-1 block w-24 rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-2 disabled:opacity-40"
            >
              {IMDB_OPTIONS.map((v) => (
                <option key={v} value={v}>
                  {v ? `${v}+` : "Any"}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-zinc-300">Min TMDB</span>
            <select
              value={minTmdb}
              onChange={(e) => setMinTmdb(Number(e.target.value))}
              className="mt-1 block w-24 rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-2"
            >
              {TMDB_OPTIONS.map((v) => (
                <option key={v} value={v}>
                  {v ? `${v}+` : "Any"}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <div className="mt-6 flex items-center gap-4">
        <button
          onClick={findMovies}
          disabled={picks.length < MIN_PICKS || loading}
          className="rounded-xl bg-amber-400 px-6 py-3 font-semibold text-zinc-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {loading ? "Finding movies…" : "Find movies"}
        </button>
        {picks.length > 0 && (
          <button onClick={startOver} className="text-sm text-zinc-500 hover:text-zinc-200">
            Start over
          </button>
        )}
        {picks.length > 0 && picks.length < MIN_PICKS && (
          <span className="text-sm text-zinc-500">Add at least one more movie.</span>
        )}
        {stale && !loading && <span className="text-sm text-amber-300/80">Your picks changed. Search again.</span>}
      </div>
      {error && <p className="mt-4 rounded-lg bg-red-950/60 p-3 text-sm text-red-300">{error}</p>}

      {/* What they share */}
      {data && data.traits.length > 0 && (
        <section className="mt-10 rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
          <h2 className="text-lg font-semibold">What they have in common</h2>
          <p className="mt-1 text-sm text-zinc-500">Tap anything you don&apos;t care about to drop it from the search.</p>
          <div className="mt-4 space-y-3">
            {CATEGORY_ORDER.map((cat) => {
              const ts = data.traits.filter((t) => t.category === cat);
              if (!ts.length) return null;
              return (
                <div key={cat} className="flex flex-wrap items-baseline gap-2">
                  <span className="w-28 flex-none text-xs uppercase tracking-wider text-zinc-500">
                    {CATEGORY_LABEL[cat]}
                  </span>
                  {ts.map((t) => {
                    const off = disabled.includes(t.id);
                    return (
                      <button
                        key={t.id}
                        onClick={() => toggleTrait(t.id)}
                        disabled={loading}
                        title={`${t.movies.join(", ")}${off ? " (ignored)" : ""}`}
                        className={`rounded-full border px-3 py-1 text-sm transition ${
                          off
                            ? "border-zinc-800 text-zinc-600 line-through"
                            : "border-amber-400/50 bg-amber-400/10 text-amber-100 hover:bg-amber-400/20"
                        }`}
                      >
                        {t.label}
                        {t.count < t.total && (
                          <span className="ml-1 text-xs text-zinc-500">
                            {t.count}/{t.total}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Results */}
      {data && (
        <section className={`mt-10 transition-opacity ${loading ? "opacity-50" : ""}`}>
          <h2 className="text-2xl font-semibold">Watch next</h2>
          {data.understood.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-sm">
              <span className="text-zinc-500">Applied:</span>
              {data.understood.map((u) => (
                <span key={u} className="rounded-full bg-amber-400/10 px-2.5 py-0.5 text-xs text-amber-200">
                  {u}
                </span>
              ))}
            </div>
          )}
          {data.notUnderstood.length > 0 && (
            <p className="mt-2 text-sm text-zinc-500">
              Didn&apos;t understand {data.notUnderstood.map((p) => `“${p}”`).join(", ")}, so{" "}
              {data.notUnderstood.length === 1 ? "it was" : "they were"} skipped. Try the suggestions under the box.
            </p>
          )}
          {data.notes.map((n) => (
            <p key={n} className="mt-2 text-sm text-zinc-500">
              {n}
            </p>
          ))}
          {data.results.length === 0 ? (
            <p className="mt-6 text-zinc-400">
              No matches found. Try switching off a trait, loosening the filters, or swapping a movie.
            </p>
          ) : (
            <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {data.results.map((r) => (
                <article
                  key={r.id}
                  className="flex gap-4 rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 transition hover:border-zinc-600"
                >
                  {r.poster ? (
                    <img src={r.poster} alt="" className="h-40 w-[6.7rem] flex-none rounded-lg object-cover" />
                  ) : (
                    <div className="h-40 w-[6.7rem] flex-none rounded-lg bg-zinc-800" />
                  )}
                  <div className="min-w-0">
                    <h3 className="font-semibold leading-tight">
                      {r.title} {r.year && <span className="font-normal text-zinc-500">({r.year})</span>}
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
                      <span className="rounded bg-amber-400/15 px-1.5 py-0.5 font-semibold text-amber-300">
                        {r.score}% match
                      </span>
                      {r.imdbRating !== null && <span>IMDb {r.imdbRating}</span>}
                      {r.tmdbRating !== null && <span>TMDB {r.tmdbRating}</span>}
                    </div>
                    {r.matched.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {r.matched.slice(0, 5).map((m) => (
                          <span key={m} className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-300">
                            {m}
                          </span>
                        ))}
                      </div>
                    )}
                    <ul className="mt-2 space-y-1 text-xs text-zinc-300">
                      {r.aiReason && <li className="text-amber-200">✦ {r.aiReason}</li>}
                      {r.reasons.slice(0, 2).map((reason) => (
                        <li key={reason} className="line-clamp-2">
                          • {reason}
                        </li>
                      ))}
                    </ul>
                    <div className="mt-2 flex gap-3 text-xs text-zinc-500">
                      <a href={r.letterboxdUrl} target="_blank" rel="noreferrer" className="hover:text-zinc-200">
                        Letterboxd
                      </a>
                      {r.imdbUrl && (
                        <a href={r.imdbUrl} target="_blank" rel="noreferrer" className="hover:text-zinc-200">
                          IMDb
                        </a>
                      )}
                      <a
                        href={`https://www.themoviedb.org/movie/${r.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="hover:text-zinc-200"
                      >
                        TMDB
                      </a>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      <footer className="mt-16 border-t border-zinc-800 pt-6 text-xs text-zinc-500">
        This product uses the TMDB API but is not endorsed or certified by TMDB. IMDb ratings via OMDb.
      </footer>
    </main>
  );
}
