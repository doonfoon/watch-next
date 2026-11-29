// IMDb ratings via the OMDb API (https://www.omdbapi.com). Optional: set OMDB_API_KEY.
//
// The free key allows 1,000 lookups a day, so:
// - successful lookups are cached for a day (a cached hit doesn't count against the limit);
// - errors are never cached, so a bad moment doesn't turn into a day of "no rating";
// - when OMDb says the daily limit is reached, we stop asking for an hour and callers skip the
//   IMDb filter instead of returning empty results.

import { unstable_cache } from "next/cache";

class OmdbLimitError extends Error {}

const BACKOFF_MS = 60 * 60 * 1000;
let limitedUntil = 0;

export function omdbEnabled(): boolean {
  return Boolean(process.env.OMDB_API_KEY);
}

/** True while we're backing off after OMDb reported its daily request limit. */
export function omdbLimited(): boolean {
  return Date.now() < limitedUntil;
}

/** Can we use IMDb ratings right now? */
export function omdbAvailable(): boolean {
  return omdbEnabled() && !omdbLimited();
}

async function fetchRating(imdbId: string): Promise<number | null> {
  const key = process.env.OMDB_API_KEY!;
  const res = await fetch(`https://www.omdbapi.com/?i=${encodeURIComponent(imdbId)}&apikey=${encodeURIComponent(key)}`, {
    cache: "no-store", // caching happens in unstable_cache below, for successes only
  });
  const data = (await res.json().catch(() => null)) as { Response?: string; imdbRating?: string; Error?: string } | null;
  if (data?.Error && /limit/i.test(data.Error)) throw new OmdbLimitError(data.Error);
  if (!res.ok) throw new Error(`OMDb responded ${res.status}${data?.Error ? `: ${data.Error}` : ""}`);
  if (data?.Response !== "True") return null; // e.g. "Movie not found!": a real answer, fine to cache
  const rating = Number.parseFloat(data.imdbRating ?? "");
  return Number.isFinite(rating) ? rating : null;
}

// Thrown errors aren't cached by unstable_cache, only returned values.
const cachedRating = unstable_cache(fetchRating, ["omdb-rating-v1"], { revalidate: 60 * 60 * 24 });

export async function getImdbRating(imdbId: string | null | undefined): Promise<number | null> {
  if (!imdbId || !omdbAvailable()) return null;
  try {
    try {
      return await cachedRating(imdbId);
    } catch (e) {
      // Outside the Next.js runtime (scripts, tests) there's no cache: call directly.
      if (e instanceof Error && /incrementalCache|static generation store/i.test(e.message)) return await fetchRating(imdbId);
      throw e;
    }
  } catch (e) {
    if (e instanceof OmdbLimitError) {
      if (!omdbLimited()) console.warn(`[omdb] Daily request limit reached (${e.message}). Skipping IMDb ratings for an hour.`);
      limitedUntil = Date.now() + BACKOFF_MS;
    } else {
      console.warn(`[omdb] Lookup failed for ${imdbId}: ${(e as Error).message}`);
    }
    return null;
  }
}

/** Note to show when a requested IMDb filter had to be skipped. */
export const IMDB_LIMIT_NOTE =
  "IMDb ratings are unavailable right now (the daily lookup limit was reached), so the IMDb filter was skipped.";
