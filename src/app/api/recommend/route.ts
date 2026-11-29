import { NextResponse } from "next/server";
import { recommend } from "@/lib/recommend";
import { TmdbBusyError, TmdbConfigError } from "@/lib/tmdb";

// Steering makes two Claude calls on top of the TMDB lookups.
export const maxDuration = 60;

const MIN_MOVIES = 2;
const MAX_MOVIES = 5;
const MAX_MODIFIER = 200;

function rating(input: unknown, max: number): number | undefined {
  return typeof input === "number" && Number.isFinite(input) && input > 0 ? Math.min(max, input) : undefined;
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const movies = Array.isArray(body.movies)
    ? [...new Set(body.movies.filter((x): x is number => Number.isInteger(x) && x > 0))].slice(0, MAX_MOVIES)
    : [];
  if (movies.length < MIN_MOVIES) {
    return NextResponse.json({ error: `Pick at least ${MIN_MOVIES} movies` }, { status: 400 });
  }
  const requiredTraits = Array.isArray(body.requiredTraits)
    ? body.requiredTraits.filter((x): x is string => typeof x === "string").slice(0, 20)
    : [];
  const disabledTraits = Array.isArray(body.disabledTraits)
    ? body.disabledTraits.filter((x): x is string => typeof x === "string").slice(0, 50)
    : [];

  try {
    const response = await recommend({
      movies,
      disabledTraits,
      requiredTraits,
      modifier: typeof body.modifier === "string" ? body.modifier.slice(0, MAX_MODIFIER) : undefined,
      minImdb: rating(body.minImdb, 10),
      minTmdb: rating(body.minTmdb, 10),
      exclude: Array.isArray(body.exclude)
        ? body.exclude.filter((x): x is number => Number.isInteger(x) && x > 0).slice(0, 1000)
        : undefined,
      excludeTitles: Array.isArray(body.excludeTitles)
        ? body.excludeTitles.filter((x): x is string => typeof x === "string" && x.length <= 200).slice(0, 10000)
        : undefined,
      limit: typeof body.limit === "number" && Number.isInteger(body.limit) ? body.limit : undefined,
      skipImdb: body.skipImdb === true,
      region: typeof body.region === "string" && /^[A-Z]{2}$/.test(body.region) ? body.region : undefined,
      services: Array.isArray(body.services)
        ? body.services.filter((x): x is number => Number.isInteger(x) && x > 0).slice(0, 40)
        : undefined,
    });
    return NextResponse.json(response);
  } catch (err) {
    console.error(err);
    const status = err instanceof TmdbConfigError ? 500 : err instanceof TmdbBusyError ? 503 : 502;
    return NextResponse.json({ error: (err as Error).message }, { status });
  }
}
