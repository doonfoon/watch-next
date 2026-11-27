"use client";

/* eslint-disable @next/next/no-img-element -- TMDB posters are already sized by the CDN */

import { useEffect, useRef, useState } from "react";

interface SearchResult {
  id: number;
  title: string;
  year: string | null;
  poster: string | null;
}

interface Recommendation {
  id: number;
  title: string;
  year: string | null;
  poster: string | null;
  overview: string;
  rating: number | null;
  score: number;
  reasons: string[];
  breakdown: Record<string, number>;
}

type Weights = { genre: number; vibe: number; director: number; writer: number; cast: number };

const WEIGHT_LABELS: { key: keyof Weights; label: string; hint: string }[] = [
  { key: "genre", label: "Genre", hint: "Comedy, horror, sci-fi…" },
  { key: "vibe", label: "Vibe", hint: "Themes, mood, setting" },
  { key: "director", label: "Directors", hint: "Same filmmakers" },
  { key: "writer", label: "Writers", hint: "Same screenwriters" },
  { key: "cast", label: "Cast", hint: "Same actors" },
];

const DEFAULT_WEIGHTS: Weights = { genre: 1, vibe: 1.5, director: 1, writer: 0.8, cast: 0.5 };
const STORAGE_KEY = "watch-next:picks";

export default function Home() {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<SearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [picks, setPicks] = useState<SearchResult[]>([]);
  const [weights, setWeights] = useState<Weights>(DEFAULT_WEIGHTS);
  const [results, setResults] = useState<Recommendation[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const searchId = useRef(0);

  // Restore picks from the last visit.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) setPicks(JSON.parse(saved));
    } catch {}
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(picks));
    } catch {}
  }, [picks]);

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
        const data = await res.json();
        if (id !== searchId.current) return;
        if (!res.ok) throw new Error(data.error ?? "Search failed");
        setSuggestions(data.results);
        setOpen(true);
      } catch (e) {
        if (id === searchId.current) setError((e as Error).message);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  function addPick(m: SearchResult) {
    setPicks((p) => (p.some((x) => x.id === m.id) || p.length >= 10 ? p : [...p, m]));
    setQuery("");
    setSuggestions([]);
    setOpen(false);
  }

  async function getRecommendations() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/recommend", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ids: picks.map((p) => p.id), weights }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Something went wrong");
      setResults(data.results);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <header className="mb-10">
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
          watch<span className="text-amber-400">next</span>
        </h1>
        <p className="mt-2 max-w-xl text-zinc-400">
          Add a few movies you love. We&apos;ll find what to watch next by matching their genre, vibe,
          directors, writers and cast.
        </p>
      </header>

      <section className="grid gap-8 lg:grid-cols-[1fr_280px]">
        <div>
          {/* Search */}
          <div className="relative">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => suggestions.length && setOpen(true)}
              onBlur={() => setTimeout(() => setOpen(false), 150)}
              onKeyDown={(e) => e.key === "Enter" && suggestions[0] && addPick(suggestions[0])}
              placeholder="Search for a movie you like…"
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

          {/* Picks */}
          <div className="mt-5 flex min-h-[3rem] flex-wrap gap-2">
            {picks.length === 0 && <p className="text-sm text-zinc-500">No movies yet — 3 to 5 works best.</p>}
            {picks.map((p) => (
              <span
                key={p.id}
                className="flex items-center gap-2 rounded-full border border-zinc-700 bg-zinc-900 py-1 pl-1 pr-3 text-sm"
              >
                {p.poster ? (
                  <img src={p.poster} alt="" className="h-8 w-8 rounded-full object-cover" />
                ) : (
                  <span className="h-8 w-8 rounded-full bg-zinc-800" />
                )}
                {p.title}
                <button
                  aria-label={`Remove ${p.title}`}
                  onClick={() => setPicks((all) => all.filter((x) => x.id !== p.id))}
                  className="ml-1 text-zinc-500 hover:text-zinc-200"
                >
                  ✕
                </button>
              </span>
            ))}
          </div>

          <button
            onClick={getRecommendations}
            disabled={picks.length === 0 || loading}
            className="mt-6 rounded-xl bg-amber-400 px-6 py-3 font-semibold text-zinc-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {loading ? "Finding movies…" : "Recommend movies"}
          </button>
          {error && <p className="mt-4 rounded-lg bg-red-950/60 p-3 text-sm text-red-300">{error}</p>}
        </div>

        {/* Weights */}
        <aside className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-zinc-400">What matters to you</h2>
          {WEIGHT_LABELS.map(({ key, label, hint }) => (
            <label key={key} className="mb-4 block">
              <div className="flex justify-between text-sm">
                <span>{label}</span>
                <span className="text-zinc-500">{hint}</span>
              </div>
              <input
                type="range"
                min={0}
                max={2}
                step={0.1}
                value={weights[key]}
                onChange={(e) => setWeights((w) => ({ ...w, [key]: Number(e.target.value) }))}
                className="mt-1 w-full accent-amber-400"
              />
            </label>
          ))}
          <button onClick={() => setWeights(DEFAULT_WEIGHTS)} className="text-xs text-zinc-500 hover:text-zinc-300">
            Reset
          </button>
        </aside>
      </section>

      {/* Results */}
      {results && (
        <section className="mt-12">
          <h2 className="mb-6 text-2xl font-semibold">Watch next</h2>
          {results.length === 0 ? (
            <p className="text-zinc-400">No matches found — try adding a different movie.</p>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {results.map((r) => (
                <a
                  key={r.id}
                  href={`https://www.themoviedb.org/movie/${r.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="group flex gap-4 rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 transition hover:border-zinc-600"
                >
                  {r.poster ? (
                    <img src={r.poster} alt="" className="h-40 w-[6.7rem] flex-none rounded-lg object-cover" />
                  ) : (
                    <div className="h-40 w-[6.7rem] flex-none rounded-lg bg-zinc-800" />
                  )}
                  <div className="min-w-0">
                    <h3 className="font-semibold leading-tight group-hover:text-amber-300">
                      {r.title} {r.year && <span className="font-normal text-zinc-500">({r.year})</span>}
                    </h3>
                    <div className="mt-1 flex items-center gap-3 text-xs text-zinc-400">
                      <span className="rounded bg-amber-400/15 px-1.5 py-0.5 font-semibold text-amber-300">
                        {r.score}% match
                      </span>
                      {r.rating !== null && <span>★ {r.rating}</span>}
                    </div>
                    <ul className="mt-2 space-y-1 text-xs text-zinc-300">
                      {r.reasons.slice(0, 3).map((reason) => (
                        <li key={reason} className="line-clamp-2">
                          • {reason}
                        </li>
                      ))}
                    </ul>
                  </div>
                </a>
              ))}
            </div>
          )}
        </section>
      )}

      <footer className="mt-16 flex items-center gap-3 border-t border-zinc-800 pt-6 text-xs text-zinc-500">
        This product uses the TMDB API but is not endorsed or certified by TMDB.
      </footer>
    </main>
  );
}
