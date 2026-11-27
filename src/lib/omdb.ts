// IMDb ratings via the OMDb API (https://www.omdbapi.com). Optional: set OMDB_API_KEY.
// Free tier: 1,000 requests/day. Responses are cached for a day.

export function omdbEnabled(): boolean {
  return Boolean(process.env.OMDB_API_KEY);
}

export async function getImdbRating(imdbId: string | null | undefined): Promise<number | null> {
  const key = process.env.OMDB_API_KEY;
  if (!key || !imdbId) return null;
  try {
    const res = await fetch(
      `https://www.omdbapi.com/?i=${encodeURIComponent(imdbId)}&apikey=${encodeURIComponent(key)}`,
      { next: { revalidate: 60 * 60 * 24 } },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { Response?: string; imdbRating?: string };
    if (data.Response !== "True") return null;
    const rating = Number.parseFloat(data.imdbRating ?? "");
    return Number.isFinite(rating) ? rating : null;
  } catch {
    return null;
  }
}
