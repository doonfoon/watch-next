import { NextResponse } from "next/server";
import { ERAS, genreDeck, type Era } from "@/lib/deck";
import { TmdbBusyError, TmdbConfigError } from "@/lib/tmdb";

export const maxDuration = 60;

const ints = (x: unknown, max: number) =>
  Array.isArray(x) ? x.filter((v): v is number => Number.isInteger(v) && v > 0).slice(0, max) : [];

/** POST /api/deck { genres, era?, exclude?, excludeTitles?, minImdb?, region?, services?, limit? } */
export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  try {
    const response = await genreDeck({
      genres: ints(body.genres, 2),
      era: typeof body.era === "string" && body.era in ERAS ? (body.era as Era) : undefined,
      exclude: ints(body.exclude, 1000),
      excludeTitles: Array.isArray(body.excludeTitles)
        ? body.excludeTitles.filter((x): x is string => typeof x === "string" && x.length <= 200).slice(0, 10000)
        : undefined,
      minImdb: typeof body.minImdb === "number" && body.minImdb > 0 ? Math.min(10, body.minImdb) : undefined,
      region: typeof body.region === "string" && /^[A-Z]{2}$/.test(body.region) ? body.region : undefined,
      services: ints(body.services, 40),
      limit: typeof body.limit === "number" ? body.limit : undefined,
    });
    return NextResponse.json(response);
  } catch (err) {
    console.error(err);
    const status = err instanceof TmdbConfigError ? 500 : err instanceof TmdbBusyError ? 503 : 502;
    return NextResponse.json({ error: (err as Error).message }, { status });
  }
}
