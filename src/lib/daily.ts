// Daily games: the same four puzzles for everyone each day, picked deterministically from the
// date and a pool of well-known films (TMDB's most-voted, which changes very slowly).

import { discover, getMovieDetails, posterUrl, type MovieDetails, type MovieSummary } from "./tmdb";

/** Daily #1 is this date (UTC). */
const EPOCH = Date.UTC(2026, 10, 29);

export interface DailyMovie {
  id: number;
  title: string;
  year: number;
  poster: string | null;
}

export interface CastRevealPuzzle {
  answer: DailyMovie;
  /** Least famous first, the star last. */
  cast: { name: string; character: string | null; photo: string | null }[];
  /** Extra clues once every actor is showing, weakest first. */
  hints: { genres: string[]; year: number; director: string | null };
}

export interface YearDartRound {
  movie: DailyMovie;
}

export interface PixelPosterPuzzle {
  answer: DailyMovie;
  poster: string; // larger size for the reveal
}

export type HlCategory = "rating" | "year" | "runtime" | "revenue";
export interface HigherLowerRound {
  category: HlCategory;
  a: DailyMovie & { value: number };
  b: DailyMovie & { value: number };
}

export interface DailyPuzzle {
  number: number;
  date: string; // YYYY-MM-DD (UTC)
  castReveal: CastRevealPuzzle;
  yearDart: YearDartRound[];
  pixelPoster: PixelPosterPuzzle;
  higherLower: HigherLowerRound[];
}

export function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

export function dailyNumber(date: string): number {
  return Math.floor((Date.parse(`${date}T00:00:00Z`) - EPOCH) / 86_400_000) + 1;
}

// Small deterministic RNG (mulberry32) seeded from a string.
function rng(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(xs: T[], rand: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const toDaily = (m: MovieSummary | MovieDetails): DailyMovie => ({
  id: m.id,
  title: m.title,
  year: Number((m.release_date ?? "0").slice(0, 4)),
  poster: posterUrl(m.poster_path, "w342"),
});

/** ~200 of the most-voted films on TMDB: famous enough to be fair game. */
async function pool(): Promise<MovieSummary[]> {
  const pages = await Promise.all(
    Array.from({ length: 10 }, (_, i) => discover({ sortBy: "vote_count.desc", minVotes: 3000, page: i + 1 }).catch(() => [])),
  );
  const seen = new Set<number>();
  return pages
    .flat()
    .filter((m) => m.poster_path && m.release_date && !m.adult && (seen.has(m.id) ? false : (seen.add(m.id), true)))
    .sort((a, b) => a.id - b.id); // stable order, so the day's picks don't depend on page shuffles
}

/** Year Dart draws one famous film from each era, so a day isn't five posters from 2012. */
const YEAR_DART_ERAS: [number, number | undefined][] = [
  [1950, 1979],
  [1980, 1989],
  [1990, 1999],
  [2000, 2009],
  [2010, undefined],
];

async function yearDartRounds(rand: () => number, avoid: Set<number>): Promise<YearDartRound[]> {
  const picks = await Promise.all(
    YEAR_DART_ERAS.map(async ([minYear, maxYear]) => {
      const pages = await Promise.all(
        [1, 2].map((page) => discover({ sortBy: "vote_count.desc", minVotes: 2000, minYear, maxYear, page }).catch(() => [])),
      );
      const films = pages
        .flat()
        .filter((m) => m.poster_path && m.release_date && !m.adult && !avoid.has(m.id))
        .sort((a, b) => a.id - b.id);
      return films;
    }),
  );
  const rounds: YearDartRound[] = [];
  for (const films of picks) {
    // Draw even when an era came back empty, so the RNG sequence stays the same for everyone.
    const k = Math.floor(rand() * Math.max(1, films.length));
    const m = films[k];
    if (m && !avoid.has(m.id)) {
      avoid.add(m.id);
      rounds.push({ movie: toDaily(m) });
    }
  }
  return shuffle(rounds, rand);
}

export async function buildDaily(date: string): Promise<DailyPuzzle> {
  const films = await pool();
  if (films.length < 40) throw new Error("Not enough films to build today's games");
  const rand = rng(`wolfpack-daily-${date}`);
  const order = shuffle(films, rand);
  let cursor = 0;
  const take = (n: number) => {
    const out = order.slice(cursor, cursor + n);
    cursor += n;
    return out;
  };

  // Cast Reveal: needs at least 6 billed actors.
  let castReveal: CastRevealPuzzle | null = null;
  for (const m of take(6)) {
    const d = await getMovieDetails(m.id).catch(() => null);
    const cast = [...(d?.credits?.cast ?? [])].sort((a, b) => a.order - b.order).slice(0, 8);
    if (d && cast.length >= 6) {
      castReveal = {
        answer: toDaily(d),
        cast: cast.reverse().map((c) => ({ name: c.name, character: c.character || null, photo: posterUrl(c.profile_path, "w185") })),
        hints: {
          genres: (d.genres ?? []).slice(0, 3).map((g) => g.name),
          year: toDaily(d).year,
          director: d.credits?.crew?.find((c) => c.job === "Director")?.name ?? null,
        },
      };
      break;
    }
  }
  if (!castReveal) throw new Error("Couldn't build Cast Reveal");

  const yearDart = await yearDartRounds(rand, new Set([castReveal.answer.id]));

  const used = new Set([castReveal.answer.id, ...yearDart.map((r) => r.movie.id)]);
  // If an era lookup failed, top up from the main pool so there are always five posters.
  while (yearDart.length < 5) {
    const m = take(1)[0];
    if (!m) break;
    if (!used.has(m.id)) {
      used.add(m.id);
      yearDart.push({ movie: toDaily(m) });
    }
  }
  let pix = take(1)[0];
  while (used.has(pix.id)) pix = take(1)[0];
  const pixelPoster = { answer: toDaily(pix), poster: posterUrl(pix.poster_path, "w500")! };

  // Higher or Lower: 10 pairs, rotating categories; box office only when both have it.
  const hlFilms = await Promise.all(take(26).filter((m) => !used.has(m.id) && m.id !== pix.id).map((m) => getMovieDetails(m.id).catch(() => null)));
  const ok = hlFilms.filter((d): d is MovieDetails => d !== null);
  const cats: HlCategory[] = ["rating", "year", "runtime", "revenue"];
  const value = (d: MovieDetails, c: HlCategory) =>
    c === "rating"
      ? Math.round((d.vote_average ?? 0) * 10) / 10
      : c === "year"
        ? Number((d.release_date ?? "0").slice(0, 4))
        : c === "runtime"
          ? d.runtime ?? 0
          : d.revenue ?? 0;
  const higherLower: HigherLowerRound[] = [];
  for (let i = 0; i + 1 < ok.length && higherLower.length < 10; i += 2) {
    const a = ok[i];
    const b = ok[i + 1];
    let category = cats[higherLower.length % cats.length];
    if (category === "revenue" && (!a.revenue || !b.revenue)) category = "rating";
    const va = value(a, category);
    const vb = value(b, category);
    if (va === vb) continue; // no ties
    higherLower.push({ category, a: { ...toDaily(a), value: va }, b: { ...toDaily(b), value: vb } });
  }

  return { number: dailyNumber(date), date, castReveal, yearDart, pixelPoster, higherLower };
}
