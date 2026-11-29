import { NextResponse } from "next/server";
import { posterUrl, searchMovies, TmdbBusyError, TmdbConfigError } from "@/lib/tmdb";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("q")?.trim() ?? "";
  if (q.length < 2) return NextResponse.json({ results: [] });

  try {
    const movies = await searchMovies(q);
    const results = movies.slice(0, 8).map((m) => ({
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
