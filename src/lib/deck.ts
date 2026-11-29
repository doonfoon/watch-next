// Swipe hunt's starter deck: no picks needed, just a genre (or two) and an optional era.
// We gather a varied set of well-liked movies in that genre (acclaimed classics, crowd
// favourites, recent hits), filter out what the viewer has seen, and deal them so decades
// and moods alternate instead of clumping.

import { getImdbRating, IMDB_LIMIT_NOTE, omdbAvailable, omdbEnabled, omdbLimited } from "./omdb";
import { buildCard, META_KEYWORDS, providerCanon, whereToWatch, type Recommendation } from "./recommend";
import { inTitleSet } from "./titles";
import { discover, GENRES, getMovieDetails, type MovieDetails, type MovieSummary } from "./tmdb";

export type Era = "classic" | "8090" | "2000s" | "recent";

export const ERAS: Record<Era, { label: string; minYear?: number; maxYear?: number }> = {
  classic: { label: "Classics", maxYear: 1979 },
  "8090": { label: "80s & 90s", minYear: 1980, maxYear: 1999 },
  "2000s": { label: "2000s", minYear: 2000, maxYear: 2014 },
  recent: { label: "Recent", minYear: 2015 },
};

export interface DeckRequest {
  genres: number[];
  era?: Era;
  exclude?: number[];
  excludeTitles?: string[];
  minImdb?: number;
  region?: string;
  services?: number[];
  limit?: number;
}

export interface DeckResponse {
  results: Recommendation[];
  notes: string[];
}

const DECK_SIZE = 48; // longer sessions need a bigger, more varied pool

const year = (d?: string) => (d ? d.slice(0, 4) : null);
const decadeOf = (d?: string) => {
  const y = Number(year(d));
  return y ? Math.floor(y / 10) * 10 : 0;
};

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const idx = i++;
        out[idx] = await fn(items[idx]);
      }
    }),
  );
  return out;
}

/** How "safe" a pick is: well rated, with enough votes to trust it. 0–100. */
function quality(m: MovieSummary): number {
  const va = m.vote_average ?? 0;
  const votes = m.vote_count ?? 0;
  return Math.max(0, Math.min(100, 45 + (va - 6.3) * 14 + Math.min(12, Math.log10(votes + 1) * 3)));
}

/** A short, specific line for a card that has no pack to compare against. */
function deckReason(d: MovieDetails, genreNames: string[]): string {
  const dec = decadeOf(d.release_date);
  const va = d.vote_average ?? 0;
  const votes = d.vote_count ?? 0;
  const label = va >= 7.8 && votes > 2000 ? "Acclaimed" : votes > 8000 ? "Crowd favourite" : va >= 7.2 ? "Well-loved" : "Fan pick";
  const themes = (d.keywords?.keywords ?? [])
    .map((k) => k.name.toLowerCase())
    .filter((k) => !META_KEYWORDS.has(k) && !genreNames.includes(k))
    .slice(0, 2);
  const genre = genreNames[0] ? ` ${genreNames[0].toLowerCase()}` : "";
  return `${label}${dec ? ` ${dec}s` : ""}${genre}${themes.length ? ` · ${themes.join(" + ")}` : ""}`;
}

const OLD_BEFORE = 1960;
const OLD_EVERY = 10;

/** Keep the order, but let at most one pre-1960 film into each run of ten cards (at slot 6). */
export function spaceOutOldies<T extends { release_date?: string }>(cards: T[]): T[] {
  const isOld = (m: T) => Number(year(m.release_date)) < OLD_BEFORE;
  const modern = cards.filter((m) => !isOld(m));
  const old = cards.filter(isOld);
  const out: T[] = [];
  while (modern.length || old.length) {
    const slot = out.length % OLD_EVERY;
    if (old.length && (slot === 5 || !modern.length)) out.push(old.shift()!);
    else out.push(modern.shift()!);
  }
  return out;
}

export async function genreDeck(req: DeckRequest): Promise<DeckResponse> {
  const notes: string[] = [];
  const genreIds = req.genres.filter((g) => GENRES.some((x) => x.id === g)).slice(0, 2);
  const genreNames = genreIds.map((g) => GENRES.find((x) => x.id === g)!.name);
  const era = req.era ? ERAS[req.era] : undefined;
  const base = { genreIds, genresAll: true, minYear: era?.minYear, maxYear: era?.maxYear };
  const safe = (p: Promise<MovieSummary[]>) => p.catch(() => [] as MovieSummary[]);

  // Several angles on the genre so the deck isn't just the ten most famous titles.
  const [canon, ...groups] = await Promise.all([
    providerCanon(req.region),
    safe(discover({ ...base, sortBy: "vote_count.desc", page: 1 })),
    safe(discover({ ...base, sortBy: "vote_count.desc", page: 2 })),
    safe(discover({ ...base, sortBy: "vote_average.desc", minVotes: 1500, page: 1 })),
    safe(discover({ ...base, sortBy: "popularity.desc", minVotes: 300, page: 1 })),
    safe(discover({ ...base, sortBy: "vote_average.desc", minVotes: 400, page: 2 })),
    safe(discover({ ...base, sortBy: "vote_count.desc", page: 3 })),
    safe(discover({ ...base, sortBy: "popularity.desc", minVotes: 300, page: 2 })),
  ]);

  const exclude = new Set(req.exclude ?? []);
  const watched = new Set(req.excludeTitles ?? []);
  let hiddenWatched = 0;
  const pool = new Map<number, MovieSummary>();
  for (const group of groups) {
    for (const m of group) {
      if (pool.has(m.id) || exclude.has(m.id) || m.adult || !m.release_date || !m.poster_path) continue;
      const y = year(m.release_date);
      if (watched.size && (inTitleSet(watched, m.title, y) || (m.original_title && inTitleSet(watched, m.original_title, y)))) {
        hiddenWatched++;
        continue;
      }
      pool.set(m.id, m);
    }
  }

  // Deal round-robin across decades (best first within each) so the first swipes cover range.
  const byDecade = new Map<number, MovieSummary[]>();
  for (const m of [...pool.values()].sort((a, b) => quality(b) - quality(a))) {
    const d = decadeOf(m.release_date);
    byDecade.set(d, [...(byDecade.get(d) ?? []), m]);
  }
  const buckets = [...byDecade.values()].sort((a, b) => quality(b[0]) - quality(a[0]));
  const dealt: MovieSummary[] = [];
  while (dealt.length < pool.size) {
    for (const b of buckets) {
      const m = b.shift();
      if (m) dealt.push(m);
    }
  }

  // Pre-1960 films are great but few people have seen them, so early on they teach us little about
  // taste. Unless the viewer asked for classics, keep them to about one in every ten cards.
  const ordered = req.era === "classic" ? dealt : spaceOutOldies(dealt);

  const want = Math.min(60, Math.max(10, req.limit ?? DECK_SIZE));
  const details = await mapLimit(ordered.slice(0, Math.round(want * 1.6)), 8, (m) => getMovieDetails(m.id).catch(() => null));

  const services = new Set(req.region ? (req.services ?? []) : []);
  // Only look up IMDb ratings when filtering by them; otherwise the page fetches ratings just for
  // the cards it actually shows (OMDb's free key allows 1,000 lookups a day).
  const filterImdb = Boolean(req.minImdb) && omdbEnabled();
  if (req.minImdb && !omdbEnabled()) notes.push("The IMDb filter needs OMDB_API_KEY on the server, so it was ignored.");
  let filteredOut = 0;
  const results: Recommendation[] = [];
  for (let i = 0; i < details.length && results.length < want; i += 8) {
    const batch = details.slice(i, i + 8).filter((d): d is MovieDetails => d !== null);
    const filtering = filterImdb && omdbAvailable();
    const ratings = filtering ? await Promise.all(batch.map((d) => getImdbRating(d.imdb_id))) : batch.map(() => null);
    batch.forEach((d, j) => {
      if (results.length >= want) return;
      const watch = whereToWatch(d, req.region, canon);
      if (services.size && !(watch?.stream ?? []).some((p) => services.has(p.id))) {
        filteredOut++;
        return;
      }
      const imdb = ratings[j];
      if (filtering && omdbAvailable() && (imdb === null || imdb < req.minImdb!)) {
        filteredOut++;
        return;
      }
      results.push(
        buildCard(d, {
          score: quality(d),
          reasons: [deckReason(d, genreNames)],
          imdbRating: imdb,
          watch,
        }),
      );
    });
  }

  if (filterImdb && omdbLimited()) notes.push(IMDB_LIMIT_NOTE);
  if (hiddenWatched) notes.push(`Hid ${hiddenWatched} movie${hiddenWatched === 1 ? "" : "s"} you've already watched on Letterboxd.`);
  if (filteredOut) notes.push(`${filteredOut} didn't pass your rating or streaming filters.`);
  return { results, notes };
}
