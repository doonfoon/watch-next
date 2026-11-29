import { NextResponse } from "next/server";
import { getMovieDetails, posterUrl, TmdbBusyError, TmdbConfigError } from "@/lib/tmdb";

/** GET /api/movies?ids=949,500 → poster-card summaries, used to restore shared links. */
export async function GET(req: Request) {
  const ids = (new URL(req.url).searchParams.get("ids") ?? "")
    .split(",")
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, 5);
  try {
    const movies = await Promise.all(ids.map((id) => getMovieDetails(id).catch(() => null)));
    const results = movies
      .filter((m) => m !== null)
      .map((m) => ({
        id: m.id,
        title: m.title,
        year: m.release_date ? m.release_date.slice(0, 4) : null,
        poster: posterUrl(m.poster_path, "w342"),
      }));
    return NextResponse.json({ results });
  } catch (err) {
    const status = err instanceof TmdbConfigError ? 500 : err instanceof TmdbBusyError ? 503 : 502;
    return NextResponse.json({ error: (err as Error).message }, { status });
  }
}
