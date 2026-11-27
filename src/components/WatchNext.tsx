"use client";

/* eslint-disable @next/next/no-img-element -- TMDB posters are already sized by the CDN */

import { useEffect, useRef, useState } from "react";

interface SearchResult {
  id: number;
  title: string;
  year: string | null;
  poster: string | null;
}

type Sentiment = "loved" | "hated";
type Pick = SearchResult & { sentiment: Sentiment };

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
  reasons: string[];
  aiReason: string | null;
  warnings: string[];
}

interface Response {
  results: Recommendation[];
  notes: string[];
  steering: { themes: string[] } | null;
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
const IMDB_OPTIONS = [0, 6, 6.5, 7, 7.5, 8, 8.5];
const TMDB_OPTIONS = [0, 6, 6.5, 7, 7.5, 8];
const MODIFIER_EXAMPLES = ["funnier", "set in space", "under 2 hours", "from before 1990", "less violent", "more romantic"];
const STORAGE_KEY = "watch-next:picks:v2";

function usePersistentPicks() {
  const [picks, setPicks] = useState<Pick[]>([]);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem("watch-next:picks");
      if (saved) {
        const parsed = JSON.parse(saved) as (SearchResult & { sentiment?: Sentiment })[];
        setPicks(parsed.map((p) => ({ ...p, sentiment: p.sentiment ?? "loved" })));
      }
    } catch {}
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(picks));
    } catch {}
  }, [picks]);
  return [picks, setPicks] as const;
}

export default function WatchNext({ features }: { features: { ai: boolean; imdb: boolean } }) {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<SearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [addAs, setAddAs] = useState<Sentiment>("loved");
  const [picks, setPicks] = usePersistentPicks();
  const [modifier, setModifier] = useState("");
  const [minImdb, setMinImdb] = useState(0);
  const [minTmdb, setMinTmdb] = useState(0);
  const [weights, setWeights] = useState<Weights>(DEFAULT_WEIGHTS);
  const [data, setData] = useState<Response | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const searchId = useRef(0);

  const loved = picks.filter((p) => p.sentiment === "loved");
  const hated = picks.filter((p) => p.sentiment === "hated");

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

  function addPick(m: SearchResult) {
    setPicks((all) => {
      const others = all.filter((x) => x.id !== m.id);
      const count = others.filter((x) => x.sentiment === addAs).length;
      if (count >= (addAs === "loved" ? 10 : 5)) return all;
      return [...others, { ...m, sentiment: addAs }];
    });
    setQuery("");
    setSuggestions([]);
    setOpen(false);
  }

  function toggle(id: number) {
    setPicks((all) =>
      all.map((p) => (p.id === id ? { ...p, sentiment: p.sentiment === "loved" ? "hated" : "loved" } : p)),
    );
  }

  async function getRecommendations() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/recommend", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          loved: loved.map((p) => p.id),
          hated: hated.map((p) => p.id),
          weights,
          modifier: features.ai ? modifier : undefined,
          minImdb: features.imdb ? minImdb : undefined,
          minTmdb,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Something went wrong");
      setData(json);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  const chip = (p: Pick) => (
    <span
      key={p.id}
      className={`flex items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-sm ${
        p.sentiment === "loved" ? "border-zinc-700 bg-zinc-900" : "border-red-900/70 bg-red-950/30"
      }`}
    >
      {p.poster ? (
        <img src={p.poster} alt="" className="h-8 w-8 rounded-full object-cover" />
      ) : (
        <span className="h-8 w-8 rounded-full bg-zinc-800" />
      )}
      {p.title}
      <button
        title={p.sentiment === "loved" ? "Move to didn't like" : "Move to loved"}
        aria-label={`Move ${p.title} to ${p.sentiment === "loved" ? "didn't like" : "loved"}`}
        onClick={() => toggle(p.id)}
        className="ml-1 text-zinc-500 hover:text-zinc-200"
      >
        ⇄
      </button>
      <button
        aria-label={`Remove ${p.title}`}
        onClick={() => setPicks((all) => all.filter((x) => x.id !== p.id))}
        className="text-zinc-500 hover:text-zinc-200"
      >
        ✕
      </button>
    </span>
  );

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <header className="mb-10">
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
          watch<span className="text-amber-400">next</span>
        </h1>
        <p className="mt-2 max-w-xl text-zinc-400">
          Add movies you love (and a few you didn&apos;t). We&apos;ll find what to watch next by matching genre, vibe,
          directors, writers and cast.
        </p>
      </header>

      <section className="grid gap-8 lg:grid-cols-[1fr_300px]">
        <div>
          {/* Search */}
          <div className="mb-2 inline-flex rounded-lg border border-zinc-700 p-0.5 text-sm">
            {(["loved", "hated"] as const).map((s) => (
              <button
                key={s}
                onClick={() => setAddAs(s)}
                className={`rounded-md px-3 py-1 ${
                  addAs === s ? (s === "loved" ? "bg-amber-400 text-zinc-950" : "bg-red-400 text-zinc-950") : "text-zinc-400"
                }`}
              >
                {s === "loved" ? "♥ Add movies I love" : "✕ Add movies I didn't like"}
              </button>
            ))}
          </div>
          <div className="relative">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => suggestions.length && setOpen(true)}
              onBlur={() => setTimeout(() => setOpen(false), 150)}
              onKeyDown={(e) => e.key === "Enter" && suggestions[0] && addPick(suggestions[0])}
              placeholder={addAs === "loved" ? "Search for a movie you love…" : "Search for a movie you didn't like…"}
              className={`w-full rounded-xl border bg-zinc-900 px-4 py-3 text-lg outline-none placeholder:text-zinc-500 ${
                addAs === "loved" ? "border-zinc-700 focus:border-amber-400" : "border-red-900 focus:border-red-400"
              }`}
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
          <h2 className="mt-5 text-xs font-semibold uppercase tracking-wider text-zinc-500">Loved</h2>
          <div className="mt-2 flex min-h-[2.5rem] flex-wrap gap-2">
            {loved.length === 0 && <p className="text-sm text-zinc-500">None yet. 3 to 5 works best.</p>}
            {loved.map(chip)}
          </div>
          {hated.length > 0 && (
            <>
              <h2 className="mt-4 text-xs font-semibold uppercase tracking-wider text-red-400/80">Didn&apos;t like</h2>
              <div className="mt-2 flex flex-wrap gap-2">{hated.map(chip)}</div>
            </>
          )}

          {/* But… */}
          {features.ai && (
            <div className="mt-6">
              <label className="block text-sm text-zinc-300" htmlFor="modifier">
                Like these, but…
              </label>
              <input
                id="modifier"
                value={modifier}
                maxLength={200}
                onChange={(e) => setModifier(e.target.value)}
                placeholder="e.g. funnier, set in space, under 2 hours"
                className="mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2.5 outline-none placeholder:text-zinc-500 focus:border-amber-400"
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
              </div>
            </div>
          )}

          <button
            onClick={getRecommendations}
            disabled={loved.length === 0 || loading}
            className="mt-6 rounded-xl bg-amber-400 px-6 py-3 font-semibold text-zinc-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {loading ? (modifier && features.ai ? "Asking Claude…" : "Finding movies…") : "Recommend movies"}
          </button>
          {error && <p className="mt-4 rounded-lg bg-red-950/60 p-3 text-sm text-red-300">{error}</p>}
        </div>

        {/* Sidebar */}
        <aside className="space-y-6">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
            <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-zinc-400">Minimum rating</h2>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <label className="block">
                <span className="text-zinc-300">IMDb</span>
                <select
                  value={minImdb}
                  disabled={!features.imdb}
                  onChange={(e) => setMinImdb(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1.5 disabled:opacity-40"
                >
                  {IMDB_OPTIONS.map((v) => (
                    <option key={v} value={v}>
                      {v ? `${v}+` : "Any"}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-zinc-300">TMDB</span>
                <select
                  value={minTmdb}
                  onChange={(e) => setMinTmdb(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1.5"
                >
                  {TMDB_OPTIONS.map((v) => (
                    <option key={v} value={v}>
                      {v ? `${v}+` : "Any"}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {!features.imdb && <p className="mt-2 text-xs text-zinc-500">IMDb filter needs an OMDb API key.</p>}
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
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
          </div>
        </aside>
      </section>

      {/* Results */}
      {data && (
        <section className="mt-12">
          <h2 className="text-2xl font-semibold">Watch next</h2>
          {data.steering && data.steering.themes.length > 0 && (
            <p className="mt-1 text-sm text-zinc-400">Steered toward: {data.steering.themes.join(", ")}</p>
          )}
          {data.notes.map((n) => (
            <p key={n} className="mt-2 text-sm text-zinc-500">
              {n}
            </p>
          ))}
          {data.results.length === 0 ? (
            <p className="mt-6 text-zinc-400">No matches found. Try loosening the filters or adding a different movie.</p>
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
                    <ul className="mt-2 space-y-1 text-xs text-zinc-300">
                      {r.aiReason && <li className="text-amber-200">✦ {r.aiReason}</li>}
                      {r.reasons.slice(0, r.aiReason ? 2 : 3).map((reason) => (
                        <li key={reason} className="line-clamp-2">
                          • {reason}
                        </li>
                      ))}
                      {r.warnings.slice(0, 1).map((w) => (
                        <li key={w} className="line-clamp-2 text-red-300/80">
                          ⚠ {w}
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
