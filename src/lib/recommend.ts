import {
  discoverByKeywords,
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

export interface Recommendation {
  id: number;
  title: string;
  year: string | null;
  poster: string | null;
  overview: string;
  rating: number | null;
  score: number; // 0–100
  reasons: string[];
  breakdown: Record<keyof Weights | "buzz", number>; // each 0–1
}

type Category = "genre" | "keyword" | "director" | "writer" | "cast";

/** A feature seen in the seeds, with which seeds it came from. */
interface Feature {
  name: string;
  seeds: string[];
}

type Profile = Record<Category, Map<number, Feature>>;

const WRITING_JOBS = new Set(["Screenplay", "Writer", "Story", "Novel", "Author", "Characters"]);
const TOP_CAST = 6;
const DETAIL_LIMIT = 45;
const RESULT_LIMIT = 24;

function year(date?: string): string | null {
  return date ? date.slice(0, 4) : null;
}

function directors(m: MovieDetails) {
  return (m.credits?.crew ?? []).filter((c) => c.job === "Director");
}

function writers(m: MovieDetails) {
  const seen = new Set<number>();
  return (m.credits?.crew ?? []).filter((c) => {
    if (c.department !== "Writing" || !WRITING_JOBS.has(c.job) || seen.has(c.id)) return false;
    seen.add(c.id);
    return true;
  });
}

function topCast(m: MovieDetails) {
  return [...(m.credits?.cast ?? [])].sort((a, b) => a.order - b.order).slice(0, TOP_CAST);
}

function featuresOf(m: MovieDetails): Record<Category, { id: number; name: string }[]> {
  return {
    genre: m.genres ?? [],
    keyword: m.keywords?.keywords ?? [],
    director: directors(m),
    writer: writers(m),
    cast: topCast(m),
  };
}

function buildProfile(seeds: MovieDetails[]): Profile {
  const profile: Profile = {
    genre: new Map(),
    keyword: new Map(),
    director: new Map(),
    writer: new Map(),
    cast: new Map(),
  };
  for (const seed of seeds) {
    const f = featuresOf(seed);
    for (const cat of Object.keys(f) as Category[]) {
      for (const { id, name } of f[cat]) {
        const entry = profile[cat].get(id) ?? { name, seeds: [] };
        if (!entry.seeds.includes(seed.title)) entry.seeds.push(seed.title);
        profile[cat].set(id, entry);
      }
    }
  }
  return profile;
}

/** Fraction of seeds sharing a feature (0–1). */
function share(profile: Profile, cat: Category, id: number, n: number): number {
  return (profile[cat].get(id)?.seeds.length ?? 0) / n;
}

function topIds(map: Map<number, Feature>, k: number, minSeeds = 1): number[] {
  return [...map.entries()]
    .filter(([, f]) => f.seeds.length >= minSeeds)
    .sort((a, b) => b[1].seeds.length - a[1].seeds.length)
    .slice(0, k)
    .map(([id]) => id);
}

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

export async function recommend(seedIds: number[], weights: Weights = DEFAULT_WEIGHTS): Promise<Recommendation[]> {
  const seeds = await Promise.all(seedIds.map((id) => getMovieDetails(id, ["recommendations", "similar"])));
  const n = seeds.length;
  const seedSet = new Set(seedIds);
  const profile = buildProfile(seeds);

  // ---- 1. Gather candidates from several sources --------------------------
  // recHits: how many seeds TMDB lists this movie as a recommendation/similar for.
  const candidates = new Map<number, { summary: MovieSummary; recHits: Set<string>; sourceHits: number }>();
  const add = (m: MovieSummary, source: { recFrom?: string }) => {
    if (seedSet.has(m.id) || m.adult) return;
    const c = candidates.get(m.id) ?? { summary: m, recHits: new Set<string>(), sourceHits: 0 };
    if (source.recFrom) c.recHits.add(source.recFrom);
    c.sourceHits++;
    candidates.set(m.id, c);
  };

  for (const s of seeds) {
    for (const m of s.recommendations?.results ?? []) add(m, { recFrom: s.title });
    for (const m of s.similar?.results ?? []) add(m, {});
  }

  const minShared = n >= 3 ? 2 : 1;
  const topDirectors = topIds(profile.director, 4);
  const topWriters = topIds(profile.writer, 3, minShared);
  const topKeywords = topIds(profile.keyword, 6, minShared);
  const topGenres = topIds(profile.genre, 2, minShared);

  const extra = await Promise.all([
    ...topDirectors.map((id) => getPersonMovies(id, "Director").catch(() => [])),
    ...topWriters.map((id) => getPersonMovies(id, "Writing").catch(() => [])),
    discoverByKeywords(topKeywords, topGenres).catch(() => []),
  ]);
  for (const group of extra) for (const m of group) add(m, {});

  // ---- 2. Cheap pre-ranking, then fetch full details for the best -------
  const pre = [...candidates.values()]
    .filter((c) => (c.summary.vote_count ?? 0) >= 30 && c.summary.release_date)
    .map((c) => {
      const genreOverlap =
        (c.summary.genre_ids ?? []).reduce((acc, g) => acc + share(profile, "genre", g, n), 0) /
        Math.max(1, c.summary.genre_ids?.length ?? 1);
      const votes = Math.log10((c.summary.vote_count ?? 0) + 1) / 4;
      return { c, pre: c.recHits.size * 2 + c.sourceHits * 0.5 + genreOverlap * 2 + votes };
    })
    .sort((a, b) => b.pre - a.pre)
    .slice(0, DETAIL_LIMIT);

  const details = await mapLimit(pre, 8, ({ c }) => getMovieDetails(c.summary.id).catch(() => null));

  // ---- 3. Score each candidate against the taste profile -----------------
  const results: Recommendation[] = [];
  details.forEach((d, i) => {
    if (!d) return;
    const recHits = pre[i].c.recHits;
    const f = featuresOf(d);
    const reasons: string[] = [];

    // Genre: how much of this movie's genre mix you like.
    const genre = f.genre.length
      ? f.genre.reduce((a, g) => a + share(profile, "genre", g.id, n), 0) / f.genre.length
      : 0;

    // Vibe: shared keywords (themes, moods, settings). Saturates at ~3 strong matches.
    const sharedKw = f.keyword.filter((k) => profile.keyword.has(k.id));
    const vibe = Math.min(1, sharedKw.reduce((a, k) => a + share(profile, "keyword", k.id, n), 0) / 2);
    if (sharedKw.length) {
      const sorted = [...sharedKw].sort(
        (a, b) => share(profile, "keyword", b.id, n) - share(profile, "keyword", a.id, n),
      );
      reasons.push(`Same vibe: ${list(sorted.map((k) => k.name), 4)}`);
    }

    const personScore = (cat: "director" | "writer" | "cast", people: { id: number; name: string }[], label: string) => {
      const matched = people.filter((p) => profile[cat].has(p.id));
      for (const p of matched.slice(0, 2)) {
        reasons.push(`${label} ${p.name} (${list(profile[cat].get(p.id)!.seeds, 2)})`);
      }
      const sum = matched.reduce((a, p) => a + share(profile, cat, p.id, n), 0);
      return matched.length ? Math.min(1, 0.6 + sum) : 0;
    };
    const director = personScore("director", f.director, "Directed by");
    const writer = personScore("writer", f.writer, "Written by");
    const castRaw = personScore("cast", f.cast, "Stars");
    const cast = castRaw ? Math.min(1, castRaw * 0.6 + 0.15 * f.cast.filter((p) => profile.cast.has(p.id)).length) : 0;

    // Buzz: TMDB's own "people who liked X also liked" signal + rating confidence.
    const recShare = recHits.size / n;
    const votes = d.vote_count ?? 0;
    const quality = Math.max(0, Math.min(1, ((d.vote_average ?? 0) - 5) / 3.5)) * Math.min(1, Math.log10(votes + 1) / 3.5);
    const buzz = 0.6 * recShare + 0.4 * quality;
    if (recHits.size) reasons.push(`Fans of ${list([...recHits], 2)} also liked this`);

    const totalW = weights.genre + weights.vibe + weights.director + weights.writer + weights.cast + 1;
    const raw =
      weights.genre * genre +
      weights.vibe * vibe +
      weights.director * director +
      weights.writer * writer +
      weights.cast * cast +
      1 * buzz;

    if (genre > 0 && reasons.length < 2) {
      const liked = f.genre.filter((g) => profile.genre.has(g.id)).map((g) => g.name);
      if (liked.length) reasons.push(`Genres you like: ${list(liked)}`);
    }

    results.push({
      id: d.id,
      title: d.title,
      year: year(d.release_date),
      poster: posterUrl(d.poster_path, "w342"),
      overview: d.overview ?? "",
      rating: d.vote_count ? Math.round((d.vote_average ?? 0) * 10) / 10 : null,
      score: Math.round((raw / totalW) * 100),
      reasons,
      breakdown: { genre, vibe, director, writer, cast, buzz },
    });
  });

  return results
    .filter((r) => r.reasons.length > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, RESULT_LIMIT);
}
