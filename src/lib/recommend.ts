import { getImdbRating, omdbEnabled } from "./omdb";
import { aiEnabled, interpretModifier, rerank, type Steering } from "./steer";
import {
  discover,
  findKeyword,
  getMovieDetails,
  getPersonMovies,
  posterUrl,
  type MovieDetails,
  type MovieSummary,
} from "./tmdb";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type TraitCategory = "genre" | "keyword" | "director" | "writer" | "cast" | "era" | "language";

/** Something the picked movies have in common, e.g. "heist" or "1990s". */
export interface Trait {
  id: string; // e.g. "keyword:9715", "era:1990", "language:ko"
  category: TraitCategory;
  label: string;
  count: number; // how many picks share it
  total: number; // how many picks there are
  movies: string[]; // which picks share it
}

export interface RecommendRequest {
  /** The 2–5 movies the user is in the mood for. */
  movies: number[];
  /** Trait ids the user switched off. */
  disabledTraits?: string[];
  /** Free text for "like these, but…", e.g. "shorter, not like Tenet". */
  modifier?: string;
  minImdb?: number;
  minTmdb?: number;
}

export interface Recommendation {
  id: number;
  title: string;
  year: string | null;
  poster: string | null;
  overview: string;
  tmdbRating: number | null;
  imdbRating: number | null;
  imdbUrl: string | null;
  letterboxdUrl: string;
  score: number; // 0–100
  matched: string[]; // labels of shared traits this movie has
  reasons: string[];
  aiReason: string | null;
}

export interface RecommendResponse {
  traits: Trait[];
  results: Recommendation[];
  notes: string[];
  steering: { themes: string[] } | null;
}

// ---------------------------------------------------------------------------
// Tuning
// ---------------------------------------------------------------------------

/** Relative importance of each kind of shared trait. */
const CATEGORY_WEIGHT: Record<TraitCategory, number> = {
  genre: 1,
  keyword: 1.6, // the "vibe": themes, moods, settings
  director: 1.3,
  writer: 1,
  cast: 0.7,
  era: 0.8,
  language: 1,
};
const MAX_KEYWORD_TRAITS = 8;
const WRITING_JOBS = new Set(["Screenplay", "Writer", "Story", "Novel", "Author", "Characters"]);
const TOP_CAST = 6;
const RESULT_LIMIT = 24;
const RERANK_LIMIT = 30;
const MIN_TMDB_VOTES = 50;
/** Minimum common-thread score (0–1) for a result when the picks share something. */
const MIN_THREAD = 0.15;

// ---------------------------------------------------------------------------
// Feature extraction
// ---------------------------------------------------------------------------

type Entity = { id: number | string; name: string };
type Features = Record<TraitCategory, Entity[]>;

function year(date?: string): string | null {
  return date ? date.slice(0, 4) : null;
}

function decadeOf(date?: string): number | null {
  const y = Number(year(date));
  return y ? Math.floor(y / 10) * 10 : null;
}

const languageNames = new Intl.DisplayNames(["en"], { type: "language" });
function languageName(code: string): string {
  try {
    return languageNames.of(code) ?? code;
  } catch {
    return code;
  }
}

function featuresOf(m: MovieDetails): Features {
  const crew = m.credits?.crew ?? [];
  const seenWriters = new Set<number>();
  const decade = decadeOf(m.release_date);
  return {
    genre: m.genres ?? [],
    keyword: m.keywords?.keywords ?? [],
    director: crew.filter((c) => c.job === "Director"),
    writer: crew.filter((c) => {
      if (c.department !== "Writing" || !WRITING_JOBS.has(c.job) || seenWriters.has(c.id)) return false;
      seenWriters.add(c.id);
      return true;
    }),
    cast: [...(m.credits?.cast ?? [])].sort((a, b) => a.order - b.order).slice(0, TOP_CAST),
    era: decade ? [{ id: decade, name: `${decade}s` }] : [],
    language: m.original_language ? [{ id: m.original_language, name: languageName(m.original_language) }] : [],
  };
}

// ---------------------------------------------------------------------------
// Shared traits
// ---------------------------------------------------------------------------

function findSharedTraits(seeds: MovieDetails[]): Trait[] {
  const n = seeds.length;
  const tally = new Map<string, Trait>();

  for (const seed of seeds) {
    const f = featuresOf(seed);
    for (const category of Object.keys(f) as TraitCategory[]) {
      for (const e of f[category]) {
        const id = `${category}:${e.id}`;
        const t = tally.get(id) ?? { id, category, label: e.name, count: 0, total: n, movies: [] };
        if (!t.movies.includes(seed.title)) {
          t.movies.push(seed.title);
          t.count++;
        }
        tally.set(id, t);
      }
    }
  }

  const shared = [...tally.values()].filter((t) => t.count >= 2 /* at least two of the picks */);
  // English is the default, so "shared English language" says nothing.
  const useful = shared.filter((t) => !(t.category === "language" && t.id === "language:en"));
  const keywords = useful
    .filter((t) => t.category === "keyword")
    .sort((a, b) => b.count - a.count)
    .slice(0, MAX_KEYWORD_TRAITS);
  const order: TraitCategory[] = ["genre", "keyword", "director", "writer", "cast", "era", "language"];
  return [...useful.filter((t) => t.category !== "keyword"), ...keywords].sort(
    (a, b) => order.indexOf(a.category) - order.indexOf(b.category) || b.count - a.count,
  );
}

/** How well a movie matches one trait (0–1). */
function matchTrait(t: Trait, f: Features, releaseDate?: string): number {
  if (t.category === "era") {
    const decade = Number(t.id.split(":")[1]);
    const y = Number(year(releaseDate));
    if (!y) return 0;
    if (y >= decade && y < decade + 10) return 1;
    return Math.abs(y - (y < decade ? decade : decade + 9)) <= 3 ? 0.5 : 0;
  }
  const key = t.id.slice(t.category.length + 1);
  return f[t.category].some((e) => String(e.id) === key) ? 1 : 0;
}

/**
 * The "common thread" score: how much of what the picks share this movie also has.
 * Each category contributes its weight once, split across its traits by how many picks share them.
 */
function threadScore(traits: Trait[], f: Features, releaseDate?: string): { score: number; matched: Trait[] } {
  const byCategory = new Map<TraitCategory, Trait[]>();
  for (const t of traits) byCategory.set(t.category, [...(byCategory.get(t.category) ?? []), t]);

  let total = 0;
  let weight = 0;
  const matched: Trait[] = [];
  for (const [category, ts] of byCategory) {
    let hit = 0;
    let max = 0;
    for (const t of ts) {
      const m = matchTrait(t, f, releaseDate);
      if (m === 1) matched.push(t); // near-misses (e.g. 2001 for "1990s") count a little but aren't labelled
      hit += m * t.count;
      max += t.count;
    }
    // Nobody hits all 8 shared keywords; a few strong ones should count fully.
    const ratio = category === "keyword" ? Math.min(1, (hit / max) * 2.5) : hit / max;
    total += CATEGORY_WEIGHT[category] * ratio;
    weight += CATEGORY_WEIGHT[category];
  }
  return { score: weight ? total / weight : 0, matched };
}

/** How much a movie resembles one specific pick (0–1), ignoring the shared traits. */
function seedSimilarity(cand: Features, seed: Features): number {
  const ids = (es: Entity[]) => new Set(es.map((e) => String(e.id)));
  const overlap = (a: Entity[], b: Entity[]) => {
    const bs = ids(b);
    return a.filter((e) => bs.has(String(e.id))).length;
  };
  const genre = cand.genre.length ? overlap(cand.genre, seed.genre) / cand.genre.length : 0;
  const kw = Math.min(1, overlap(cand.keyword, seed.keyword) / 3);
  const people =
    overlap(cand.director, seed.director) + overlap(cand.writer, seed.writer) + overlap(cand.cast, seed.cast) > 0
      ? 1
      : 0;
  return 0.3 * genre + 0.5 * kw + 0.2 * people;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx]);
    }
  });
  await Promise.all(workers);
  return out;
}

function list(names: string[], max = 3): string {
  const shown = names.slice(0, max);
  return shown.join(", ") + (names.length > max ? ` +${names.length - max} more` : "");
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const traitKey = (t: Trait) => Number(t.id.split(":")[1]);

// ---------------------------------------------------------------------------
// Pipeline
// ---------------------------------------------------------------------------

export async function recommend(req: RecommendRequest): Promise<RecommendResponse> {
  const notes: string[] = [];
  const modifier = req.modifier?.trim() || "";
  const useAi = Boolean(modifier) && aiEnabled();
  if (modifier && !useAi) notes.push("“But…” requests need ANTHROPIC_API_KEY on the server, so it was ignored.");

  const seeds = await Promise.all(req.movies.map((id) => getMovieDetails(id, ["recommendations", "similar"])));
  const n = seeds.length;
  const seedTitles = seeds.map((m) => m.title);
  const seedFeatures = seeds.map(featuresOf);

  // Start interpreting the "but…" text while we gather candidates.
  const steeringPromise: Promise<Steering | null> = useAi
    ? interpretModifier(seedTitles, modifier).catch((err) => {
        console.error("interpretModifier failed", err);
        return null;
      })
    : Promise.resolve(null);

  // ---- 1. What do the picks have in common? ------------------------------
  const traits = findSharedTraits(seeds);
  const disabled = new Set(req.disabledTraits ?? []);
  const active = traits.filter((t) => !disabled.has(t.id));
  if (traits.length === 0) {
    notes.push("These movies don’t have much in common, so results match any of them.");
  }
  const activeOf = (c: TraitCategory) => active.filter((t) => t.category === c);

  // ---- 2. Gather candidates ---------------------------------------------
  type Candidate = { summary: MovieSummary; recHits: Set<string>; sourceHits: number };
  const exclude = new Set(req.movies);
  const candidates = new Map<number, Candidate>();
  const add = (m: MovieSummary, recFrom?: string) => {
    if (exclude.has(m.id) || m.adult) return;
    const c = candidates.get(m.id) ?? { summary: m, recHits: new Set(), sourceHits: 0 };
    if (recFrom) c.recHits.add(recFrom);
    c.sourceHits++;
    candidates.set(m.id, c);
  };

  for (const s of seeds) {
    for (const m of s.recommendations?.results ?? []) add(m, s.title);
    for (const m of s.similar?.results ?? []) add(m);
  }

  const era = activeOf("era")[0];
  const eraLimits = era ? { minYear: traitKey(era) - 3, maxYear: traitKey(era) + 12 } : {};
  const sharedGenres = activeOf("genre").map(traitKey);
  const sharedKeywords = activeOf("keyword").map(traitKey);
  const safe = (p: Promise<MovieSummary[]>) => p.catch(() => [] as MovieSummary[]);
  const extra = await Promise.all([
    ...activeOf("director").map((t) => safe(getPersonMovies(traitKey(t), "Director"))),
    ...activeOf("writer").map((t) => safe(getPersonMovies(traitKey(t), "Writing"))),
    sharedKeywords.length
      ? safe(discover({ keywordIds: sharedKeywords, genreIds: sharedGenres, ...eraLimits }))
      : Promise.resolve([]),
    sharedGenres.length && era
      ? safe(discover({ genreIds: sharedGenres, ...eraLimits }))
      : Promise.resolve([]),
  ]);
  for (const group of extra) for (const m of group) add(m);

  const steering = await steeringPromise;
  if (useAi && !steering) notes.push("Couldn’t interpret the “but…” request, so it was skipped.");
  if (steering) {
    const themeKeywords = (await Promise.all(steering.themes.map((t) => findKeyword(t).catch(() => null)))).filter(
      (k) => k !== null,
    );
    const limits = {
      withoutGenreIds: steering.avoidGenreIds,
      minYear: steering.minYear ?? undefined,
      maxYear: steering.maxYear ?? undefined,
      maxRuntime: steering.maxRuntime ?? undefined,
    };
    const genreIds = steering.boostGenreIds.length ? steering.boostGenreIds : sharedGenres;
    const steered = await Promise.all([
      themeKeywords.length
        ? safe(discover({ ...limits, keywordIds: themeKeywords.map((k) => k.id), genreIds }))
        : Promise.resolve([]),
      sharedKeywords.length ? safe(discover({ ...limits, keywordIds: sharedKeywords, genreIds })) : Promise.resolve([]),
    ]);
    for (const group of steered) for (const m of group) add(m);
  }

  // ---- 3. Hard filters + cheap pre-rank ---------------------------------
  const inYearRange = (date?: string) => {
    const y = Number(year(date));
    return (!steering?.minYear || y >= steering.minYear) && (!steering?.maxYear || y <= steering.maxYear);
  };
  const avoid = new Set(steering?.avoidGenreIds ?? []);
  const boost = new Set(steering?.boostGenreIds ?? []);
  const sharedGenreSet = new Set(sharedGenres);
  const detailLimit = steering || req.minImdb || req.minTmdb ? 60 : 45;

  const pre = [...candidates.values()]
    .filter((c) => (c.summary.vote_count ?? 0) >= 30 && c.summary.release_date)
    .filter((c) => !(c.summary.genre_ids ?? []).some((g) => avoid.has(g)) && inYearRange(c.summary.release_date))
    .filter((c) => !req.minTmdb || (c.summary.vote_average ?? 0) >= req.minTmdb - 0.3)
    .map((c) => {
      const g = c.summary.genre_ids ?? [];
      const genreHit = sharedGenreSet.size ? g.filter((id) => sharedGenreSet.has(id)).length / sharedGenreSet.size : 0;
      const steerHit = boost.size ? g.filter((id) => boost.has(id)).length / boost.size : 0;
      const votes = Math.log10((c.summary.vote_count ?? 0) + 1) / 4;
      // Being recommended from several picks is the strongest "fits the group" signal.
      return { c, pre: c.recHits.size * 2.5 + c.sourceHits * 0.5 + genreHit * 2 + steerHit * 3 + votes };
    })
    .sort((a, b) => b.pre - a.pre)
    .slice(0, detailLimit);

  const details = await mapLimit(pre, 8, ({ c }) => getMovieDetails(c.summary.id).catch(() => null));

  // ---- 4. Score ----------------------------------------------------------
  interface Scored {
    details: MovieDetails;
    score: number;
    matched: Trait[];
    reasons: string[];
  }
  let filteredByRating = 0;
  let scored: Scored[] = [];
  details.forEach((d, i) => {
    if (!d) return;
    if (steering?.maxRuntime && d.runtime && d.runtime > steering.maxRuntime) return;
    if (req.minTmdb && ((d.vote_count ?? 0) < MIN_TMDB_VOTES || (d.vote_average ?? 0) < req.minTmdb)) {
      filteredByRating++;
      return;
    }

    const f = featuresOf(d);
    const recHits = pre[i].c.recHits;
    const thread = threadScore(active, f, d.release_date);
    // Must share some of the common thread, not just be recommended from one pick.
    if (active.length && thread.score < MIN_THREAD) return;

    // Breadth: resembles all the picks, not just one of them.
    const sims = seedFeatures.map((sf) => seedSimilarity(f, sf));
    const breadth = sims.reduce((a, s) => a + Math.min(1, s / 0.4), 0) / n;

    const votes = d.vote_count ?? 0;
    const quality = clamp01(((d.vote_average ?? 0) - 5) / 3.5) * Math.min(1, Math.log10(votes + 1) / 3.5);
    const buzz = 0.6 * (recHits.size / n) + 0.4 * quality;

    let steer = 0;
    if (boost.size) steer = f.genre.filter((g) => boost.has(Number(g.id))).length / boost.size;

    const parts = active.length
      ? [
          [0.55, thread.score],
          [0.2, breadth],
          [0.25, buzz],
        ]
      : [
          [0.65, breadth],
          [0.35, buzz],
        ];
    if (boost.size) parts.push([0.3, steer]);
    const totalW = parts.reduce((a, [w]) => a + w, 0);
    const score = (parts.reduce((a, [w, v]) => a + w * v, 0) / totalW) * 100;

    // Explanations.
    const reasons: string[] = [];
    for (const t of thread.matched.filter((t) => ["director", "writer"].includes(t.category)).slice(0, 2)) {
      reasons.push(`${t.category === "director" ? "Directed" : "Written"} by ${t.label}, like ${list(t.movies, 2)}`);
    }
    const castHit = thread.matched.find((t) => t.category === "cast");
    if (castHit) reasons.push(`Stars ${castHit.label}, like ${list(castHit.movies, 2)}`);
    if (recHits.size >= 2) reasons.push(`Fans of ${list([...recHits], 3)} also liked this`);
    else if (recHits.size === 1) reasons.push(`Fans of ${[...recHits][0]} also liked this`);
    if (!active.length) {
      const closest = sims.indexOf(Math.max(...sims));
      if (sims[closest] > 0) reasons.push(`Closest to ${seedTitles[closest]}`);
    }

    scored.push({ details: d, score, matched: thread.matched, reasons });
  });
  scored.sort((a, b) => b.score - a.score);

  // ---- 5. "But…" rerank with Claude -------------------------------------
  const aiReasons = new Map<number, string>();
  const finalScore = new Map(scored.map((s) => [s.details.id, s.score]));
  if (steering) {
    try {
      const fits = await rerank(
        seedTitles,
        modifier,
        scored.slice(0, RERANK_LIMIT).map((s) => ({
          id: s.details.id,
          title: s.details.title,
          year: year(s.details.release_date),
          genres: s.details.genres.map((g) => g.name),
          keywords: (s.details.keywords?.keywords ?? []).map((k) => k.name),
          overview: s.details.overview ?? "",
        })),
      );
      if (fits.size) {
        for (const s of scored) {
          const fit = fits.get(s.details.id);
          if (fit) aiReasons.set(s.details.id, fit.reason);
          // Blend: common thread 40%, request fit 60%. Unrated movies sink.
          finalScore.set(s.details.id, 0.4 * s.score + (fit ? 6 * fit.fit : 0));
        }
        scored = [...scored].sort((a, b) => finalScore.get(b.details.id)! - finalScore.get(a.details.id)!);
      }
    } catch (err) {
      console.error("rerank failed", err);
      notes.push("AI reranking failed; showing standard matches for your “but…” request.");
    }
  }

  // Drop matches we can't explain.
  scored = scored.filter((s) => s.matched.length || s.reasons.length || aiReasons.has(s.details.id));

  // ---- 6. IMDb ratings (filter + display) -------------------------------
  const wantImdb = omdbEnabled();
  if (req.minImdb && !wantImdb) notes.push("The IMDb filter needs OMDB_API_KEY on the server, so it was ignored.");
  const imdb = new Map<number, number | null>();
  const kept: Scored[] = [];
  const BATCH = 8;
  for (let i = 0; i < scored.length && kept.length < RESULT_LIMIT; i += BATCH) {
    const batch = scored.slice(i, i + BATCH);
    if (wantImdb) {
      const ratings = await Promise.all(batch.map((s) => getImdbRating(s.details.imdb_id)));
      batch.forEach((s, j) => imdb.set(s.details.id, ratings[j]));
    }
    for (const s of batch) {
      if (kept.length >= RESULT_LIMIT) break;
      if (wantImdb && req.minImdb) {
        const r = imdb.get(s.details.id);
        if (r === null || r === undefined || r < req.minImdb) {
          filteredByRating++;
          continue;
        }
      }
      kept.push(s);
    }
  }
  if (filteredByRating) {
    notes.push(`${filteredByRating} match${filteredByRating === 1 ? " was" : "es were"} hidden by your rating filters.`);
  }

  const results: Recommendation[] = kept.map((s) => {
    const d = s.details;
    return {
      id: d.id,
      title: d.title,
      year: year(d.release_date),
      poster: posterUrl(d.poster_path, "w342"),
      overview: d.overview ?? "",
      tmdbRating: d.vote_count ? Math.round((d.vote_average ?? 0) * 10) / 10 : null,
      imdbRating: imdb.get(d.id) ?? null,
      imdbUrl: d.imdb_id ? `https://www.imdb.com/title/${d.imdb_id}/` : null,
      letterboxdUrl: `https://letterboxd.com/tmdb/${d.id}/`,
      score: Math.round(Math.min(100, finalScore.get(d.id) ?? s.score)),
      matched: s.matched
        .filter((t) => !["director", "writer", "cast"].includes(t.category))
        .map((t) => t.label),
      reasons: s.reasons,
      aiReason: aiReasons.get(d.id) ?? null,
    };
  });

  return { traits, results, notes, steering: steering ? { themes: steering.themes } : null };
}
