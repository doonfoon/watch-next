import { NextResponse } from "next/server";
import { buildDaily, todayUtc } from "@/lib/daily";
import { TmdbBusyError, TmdbConfigError } from "@/lib/tmdb";

export const maxDuration = 60;

/** GET /api/daily?date=YYYY-MM-DD (defaults to today, UTC) → the day's four puzzles. */
export async function GET(req: Request) {
  const param = new URL(req.url).searchParams.get("date");
  const today = todayUtc();
  // No peeking ahead: only today or earlier.
  const date = param && /^\d{4}-\d{2}-\d{2}$/.test(param) && param <= today ? param : today;
  try {
    const puzzle = await buildDaily(date);
    return NextResponse.json(puzzle, {
      headers: { "cache-control": "public, s-maxage=3600, stale-while-revalidate=86400" },
    });
  } catch (err) {
    console.error(err);
    const status = err instanceof TmdbConfigError ? 500 : err instanceof TmdbBusyError ? 503 : 502;
    return NextResponse.json({ error: (err as Error).message }, { status });
  }
}
