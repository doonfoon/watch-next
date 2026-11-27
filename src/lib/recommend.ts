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

/** How much each signal matters. Values are relative (0–2 in the UI). */
export interface Weights {
  genre: number;
  vibe: number; // TMDB keywords: themes, moods, settings
  director: number;
  writer: number;
  cast: number;
}

export const DEFAULT_WEIGHTS: Weights = {
  genre: 1,
  vibe: 1.5,
  director: 1,
  writer: 0.8,
  cast: 0.5,
};

export interface RecommendRequest {
  loved: number[];
  hated: number[];
  weights: Weights;
  /** Free text for "like these, but…", e.g. "funnier and under 2 hours". */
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
  reasons: string[];
  aiReason: string | null;
  warnings: string[];
}

export interface RecommendResponse {
  results: Recommendation[];
  notes: string[];
  steering: { themes: string[] } | null;
}

type Category = "genre" | "keyword" | "director" | "writer" | "cast";

/** A feature seen in a set of movies, with the titles it came from. */
interface Feature {
  name: string;
  seeds: string[];
}

type Profile = Record<Category, Map<number, Feature>>;

const CATEGORIES: Category[] = ["genre", "keyword", "director", "writer", "cast"];
const WRITING_JOBS = new Set(["Screenplay", "Writer", "Story", "Novel", "Author", "Characters"]);
const TOP_CAST = 6;
const RESULT_LIMIT = 24;
const RERANK_LIMIT = 30;
const MIN_TMDB_VOTES = 50;

// ---------------------------------------------------------------------------
// Feature extraction & profiles
// ---------------------------------------------------------------------------

function year(date?: string): string | null {
  return date ? date.slice(0, 4) : null;
}

function featuresOf(m: MovieDetails): Record<Category, { id: number; name: string }[]> {
  const crew = m.credits?.crew ?? [];
  const seenWriters = new Set<number>();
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
  };
}

function emptyProfile(): Profile {
  return { genre: new Map(), keyword: new Map(), director: new Map(), writer: new Map(), cast: new Map() };
}

function buildProfile(movies: MovieDetails[]): Profile {
  const profile = emptyProfile();
  for (const movie of movies) {
    const f = featuresOf(movie);
    for (const cat of CATEGORIES) {
      for (const { id, name } of f[cat]) {
        const entry = profile[cat].get(id) ?? { name, seeds: [] };
        if (!entry.seeds.includes(movie.title)) entry.seeds.push(movie.title);
        profile[cat].set(id, entry);
      }
    }
  }
  return profile;
}

/** Features of the disliked movies that the loved movies don't share: what actually sets them apart. */
function distinctProfile(hated: Profile, loved: Profile): Profile {
  const out = emptyProfile();
  for (const cat of CATEGORIES) {
    for (const [id, f] of hated[cat]) if (!loved[cat].has(id)) out[cat].set(id, f);
  }
  return out;
}

/** Fraction of profile movies sharing a feature (0–1). */
function share(profile: Profile, cat: Category, id: number, n: number): number {
  return n ? (profile[cat].get(id)?.seeds.length ?? 0) / n : 0;
}

function topIds(map: Map<number, Feature>, k: number, minSeeds = 1): number[] {
  return [...map.entries()]
    .filter(([, f]) => f.seeds.length >= minSeeds)
    .sort((a, b) => b[1].seeds.length - a[1].seeds.length)
    .slice(0, k)
    .map(([id]) => id);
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

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

interface Scored {
  details: MovieDetails;
  taste: number; // 0–100 after dislike penalty
  reasons: string[];
  warnings: string[];
}

function scoreCandidate(
  d: MovieDetails,
  ctx: {
    loved: Profile;
    nLoved: number;
    hatedDistinct: Profile;
    nHated: number;
    recHits: Set<string>;
    hatedRecHits: Set<string>;
    weights: Weights;
    steering: Steering | null;
  },
): Scored {
  const { loved, nLoved: n, hatedDistinct, nHated, weights, steering } = ctx;
  const f = featuresOf(d);
  const reasons: string[] = [];

  // --- Positive signals (each 0–1) ---------------------------------------
  const genre = f.genre.length ? f.genre.reduce((a, g) => a + share(loved, "genre", g.id, n), 0) / f.genre.length : 0;

  const sharedKw = f.keyword
    .filter((k) => loved.keyword.has(k.id))
    .sort((a, b) => share(loved, "keyword", b.id, n) - share(loved, "keyword", a.id, n));
  const vibe = Math.min(1, sharedKw.reduce((a, k) => a + share(loved, "keyword", k.id, n), 0) / 2);
  if (sharedKw.length) reasons.push(`Same vibe: ${list(sharedKw.map((k) => k.name), 4)}`);

  const person = (cat: "director" | "writer" | "cast", label: string) => {
    const matched = f[cat].filter((p) => loved[cat].has(p.id));
    for (const p of matched.slice(0, 2)) reasons.push(`${label} ${p.name} (${list(loved[cat].get(p.id)!.seeds, 2)})`);
    const sum = matched.reduce((a, p) => a + share(loved, cat, p.id, n), 0);
    return { matched: matched.length, score: matched.length ? Math.min(1, 0.6 + sum) : 0 };
  };
  const director = person("director", "Directed by").score;
  const writer = person("writer", "Written by").score;
  const castMatch = person("cast", "Stars");
  const cast = castMatch.matched ? Math.min(1, castMatch.score * 0.6 + 0.15 * castMatch.matched) : 0;

  // Buzz: TMDB's "people who liked X also liked" + rating confidence.
  const votes = d.vote_count ?? 0;
  const quality = clamp01(((d.vote_average ?? 0) - 5) / 3.5) * Math.min(1, Math.log10(votes + 1) / 3.5);
  const buzz = 0.6 * (ctx.recHits.size / n) + 0.4 * quality;
  if (ctx.recHits.size) reasons.push(`Fans of ${list([...ctx.recHits], 2)} also liked this`);

  // Steering: share of the requested genres this movie has.
  let steer = 0;
  let steerWeight = 0;
  if (steering?.boostGenreIds.length) {
    const ids = new Set(f.genre.map((g) => g.id));
    steer = steering.boostGenreIds.filter((id) => ids.has(id)).length / steering.boostGenreIds.length;
    steerWeight = 1.5;
  }

  if (genre > 0 && reasons.length < 2) {
    const liked = f.genre.filter((g) => loved.genre.has(g.id)).map((g) => g.name);
    if (liked.length) reasons.push(`Genres you like: ${list(liked)}`);
  }

  const totalW = weights.genre + weights.vibe + weights.director + weights.writer + weights.cast + 1 + steerWeight;
  const positive =
    (weights.genre * genre +
      weights.vibe * vibe +
      weights.director * director +
      weights.writer * writer +
      weights.cast * cast +
      buzz +
      steerWeight * steer) /
    totalW;

  // --- Dislike penalty (0–1) --------------------------------------------
  const warnings: string[] = [];
  let penalty = 0;
  if (nHated) {
    const hGenre = f.genre.length
      ? f.genre.reduce((a, g) => a + share(hatedDistinct, "genre", g.id, nHated), 0) / f.genre.length
      : 0;
    const hKw = f.keyword.filter((k) => hatedDistinct.keyword.has(k.id));
    const hVibe = Math.min(1, hKw.reduce((a, k) => a + share(hatedDistinct, "keyword", k.id, nHated), 0) / 2);
    const hPeople = (["director", "writer", "cast"] as const).flatMap((cat) =>
      f[cat].filter((p) => hatedDistinct[cat].has(p.id)).map((p) => ({ cat, p })),
    );
    const hPeopleScore = Math.min(1, hPeople.reduce((a, { cat }) => a + (cat === "cast" ? 0.4 : 1), 0));
    const hRec = ctx.hatedRecHits.size / nHated;

    penalty = clamp01(0.25 * hGenre + 0.35 * hVibe + 0.3 * hPeopleScore + 0.4 * hRec);

    if (penalty >= 0.15) {
      if (hKw.length) {
        const from = hatedDistinct.keyword.get(hKw[0].id)!.seeds;
        warnings.push(`Shares ${list(hKw.map((k) => k.name), 3)} with ${list(from, 2)}`);
      }
      for (const { cat, p } of hPeople.slice(0, 1)) {
        const role = cat === "director" ? "Directed by" : cat === "writer" ? "Written by" : "Stars";
        warnings.push(`${role} ${p.name}, like ${list(hatedDistinct[cat].get(p.id)!.seeds, 2)}`);
      }
      if (hRec) warnings.push(`Often recommended to fans of ${list([...ctx.hatedRecHits], 2)}`);
    }
  }

  return { details: d, taste: positive * (1 - 0.7 * penalty) * 100, reasons, warnings };
}

// ---------------------------------------------------------------------------
// Pipeline
// ---------------------------------------------------------------------------

export async function recommend(req: RecommendRequest): Promise<RecommendResponse> {
  const notes: string[] = [];
  const modifier = req.modifier?.trim() || "";
  const useAi = Boolean(modifier) && aiEnabled();
  if (modifier && !useAi) notes.push("“But…” requests need ANTHROPIC_API_KEY on the server, so it was ignored.");

  const [loved, hated] = await Promise.all([
    Promise.all(req.loved.map((id) => getMovieDetails(id, ["recommendations", "similar"]))),
    Promise.all(req.hated.map((id) => getMovieDetails(id, ["recommendations"]))),
  ]);
  const lovedTitles = loved.map((m) => m.title);
  const hatedTitles = hated.map((m) => m.title);

  // Start interpreting the "but…" text while we gather candidates.
  const steeringPromise: Promise<Steering | null> = useAi
    ? interpretModifier(lovedTitles, modifier).catch((err) => {
        console.error("interpretModifier failed", err);
        return null;
      })
    : Promise.resolve(null);

  const n = loved.length;
  const lovedProfile = buildProfile(loved);
  const hatedDistinct = distinctProfile(buildProfile(hated), lovedProfile);
  const exclude = new Set([...req.loved, ...req.hated]);

  // ---- 1. Gather candidates ---------------------------------------------
  type Candidate = { summary: MovieSummary; recHits: Set<string>; hatedRecHits: Set<string>; sourceHits: number };
  const candidates = new Map<number, Candidate>();
  const add = (m: MovieSummary, src: { recFrom?: string } = {}) => {
    if (exclude.has(m.id) || m.adult) return;
    const c = candidates.get(m.id) ?? { summary: m, recHits: new Set(), hatedRecHits: new Set(), sourceHits: 0 };
    if (src.recFrom) c.recHits.add(src.recFrom);
    c.sourceHits++;
    candidates.set(m.id, c);
  };

  for (const s of loved) {
    for (const m of s.recommendations?.results ?? []) add(m, { recFrom: s.title });
    for (const m of s.similar?.results ?? []) add(m);
  }

  const minShared = n >= 3 ? 2 : 1;
  const topKeywords = topIds(lovedProfile.keyword, 6, minShared);
  const topGenres = topIds(lovedProfile.genre, 2, minShared);
  const extra = await Promise.all([
    ...topIds(lovedProfile.director, 4).map((id) => getPersonMovies(id, "Director").catch(() => [])),
    ...topIds(lovedProfile.writer, 3, minShared).map((id) => getPersonMovies(id, "Writing").catch(() => [])),
    topKeywords.length ? discover({ keywordIds: topKeywords, genreIds: topGenres }).catch(() => []) : [],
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
    const safe = (p: Promise<MovieSummary[]>) => p.catch(() => [] as MovieSummary[]);
    const steered = await Promise.all([
      themeKeywords.length
        ? safe(discover({ ...limits, keywordIds: themeKeywords.map((k) => k.id), genreIds: steering.boostGenreIds }))
        : [],
      safe(
        discover({
          ...limits,
          keywordIds: topKeywords,
          genreIds: steering.boostGenreIds.length ? steering.boostGenreIds : topGenres,
        }),
      ),
    ]);
    for (const group of steered) for (const m of group) add(m);
  }

  // TMDB "recommended for" signals from disliked movies.
  for (const h of hated) {
    for (const m of h.recommendations?.results ?? []) candidates.get(m.id)?.hatedRecHits.add(h.title);
  }

  // ---- 2. Hard filters + cheap pre-rank ---------------------------------
  const inYearRange = (date?: string) => {
    const y = Number(year(date));
    return (!steering?.minYear || y >= steering.minYear) && (!steering?.maxYear || y <= steering.maxYear);
  };
  const avoid = new Set(steering?.avoidGenreIds ?? []);
  const boost = new Set(steering?.boostGenreIds ?? []);
  const detailLimit = steering || req.minImdb || req.minTmdb ? 60 : 45;

  const pre = [...candidates.values()]
    .filter((c) => (c.summary.vote_count ?? 0) >= 30 && c.summary.release_date)
    .filter((c) => !(c.summary.genre_ids ?? []).some((g) => avoid.has(g)) && inYearRange(c.summary.release_date))
    .filter((c) => !req.minTmdb || (c.summary.vote_average ?? 0) >= req.minTmdb - 0.3) // final check uses details
    .map((c) => {
      const g = c.summary.genre_ids ?? [];
      const genreOverlap = g.reduce((a, id) => a + share(lovedProfile, "genre", id, n), 0) / Math.max(1, g.length);
      const steerHit = boost.size ? g.filter((id) => boost.has(id)).length / boost.size : 0;
      const votes = Math.log10((c.summary.vote_count ?? 0) + 1) / 4;
      return {
        c,
        pre: c.recHits.size * 2 + c.sourceHits * 0.5 + genreOverlap * 2 + steerHit * 3 + votes - c.hatedRecHits.size,
      };
    })
    .sort((a, b) => b.pre - a.pre)
    .slice(0, detailLimit);

  const details = await mapLimit(pre, 8, ({ c }) => getMovieDetails(c.summary.id).catch(() => null));

  // ---- 3. Score against the taste profile -------------------------------
  let filteredByRating = 0;
  let scored: Scored[] = [];
  details.forEach((d, i) => {
    if (!d) return;
    if (steering?.maxRuntime && d.runtime && d.runtime > steering.maxRuntime) return;
    if (req.minTmdb && ((d.vote_count ?? 0) < MIN_TMDB_VOTES || (d.vote_average ?? 0) < req.minTmdb)) {
      filteredByRating++;
      return;
    }
    scored.push(
      scoreCandidate(d, {
        loved: lovedProfile,
        nLoved: n,
        hatedDistinct,
        nHated: hated.length,
        recHits: pre[i].c.recHits,
        hatedRecHits: pre[i].c.hatedRecHits,
        weights: req.weights,
        steering,
      }),
    );
  });
  scored.sort((a, b) => b.taste - a.taste);

  // ---- 4. "But…" rerank with Claude -------------------------------------
  const aiReasons = new Map<number, string>();
  let finalScore = new Map(scored.map((s) => [s.details.id, s.taste]));
  if (steering) {
    const top = scored.slice(0, RERANK_LIMIT);
    try {
      const fits = await rerank(
        lovedTitles,
        hatedTitles,
        modifier,
        top.map((s) => ({
          id: s.details.id,
          title: s.details.title,
          year: year(s.details.release_date),
          genres: s.details.genres.map((g) => g.name),
          keywords: (s.details.keywords?.keywords ?? []).map((k) => k.name),
          overview: s.details.overview ?? "",
        })),
      );
      if (fits.size) {
        finalScore = new Map(
          scored.map((s) => {
            const fit = fits.get(s.details.id);
            if (fit) aiReasons.set(s.details.id, fit.reason);
            // Blend: taste profile 40%, request fit 60%. Unrated movies sink.
            return [s.details.id, 0.4 * s.taste + (fit ? 6 * fit.fit : 0)];
          }),
        );
        scored = [...scored].sort((a, b) => finalScore.get(b.details.id)! - finalScore.get(a.details.id)!);
      }
    } catch (err) {
      console.error("rerank failed", err);
      notes.push("AI reranking failed; showing standard matches for your “but…” request.");
    }
  }

  // Drop matches we can't explain.
  scored = scored.filter((s) => s.reasons.length > 0 || aiReasons.has(s.details.id));

  // ---- 5. IMDb ratings (filter + display) -------------------------------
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
      score: Math.round(Math.min(100, finalScore.get(d.id) ?? s.taste)),
      reasons: s.reasons,
      aiReason: aiReasons.get(d.id) ?? null,
      warnings: s.warnings,
    };
  });

  return { results, notes, steering: steering ? { themes: steering.themes } : null };
}
