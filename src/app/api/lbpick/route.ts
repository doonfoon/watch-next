import { NextResponse } from "next/server";
import { letterboxdPick, PICK_ERAS, type PickRequest } from "@/lib/lbpick";
import { TmdbBusyError, TmdbConfigError } from "@/lib/tmdb";

export const maxDuration = 60;

const film = (x: unknown) => {
  const f = x as { title?: unknown; year?: unknown };
  return typeof f?.title === "string" && f.title.length < 300 ? { title: f.title, year: typeof f.year === "string" ? f.year.slice(0, 4) : null } : null;
};

/** POST /api/lbpick { source, watchlist?, rated?, meanRating?, genres?, maxRuntime?, era?, region?, services?, exclude?, excludeTitles?, seed? } */
export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  const source = body.source === "new" ? "new" : "watchlist";
  const nums = (v: unknown, max: number) => (Array.isArray(v) ? v.filter((n) => Number.isInteger(n)).slice(0, max) : []);
  const request: PickRequest = {
    source,
    watchlist: (Array.isArray(body.watchlist) ? body.watchlist : [])
      .slice(0, 3000)
      .map((x) => {
        const f = film(x);
        const added = (x as { added?: unknown })?.added;
        return f ? { ...f, added: typeof added === "string" ? added.slice(0, 10) : null } : null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null),
    rated: (Array.isArray(body.rated) ? body.rated : [])
      .slice(0, 120)
      .map((x) => {
        const f = film(x);
        const r = x as { rating?: unknown; liked?: unknown; date?: unknown };
        const rating = Number(r?.rating);
        return f && rating > 0 && rating <= 5
          ? { ...f, rating, liked: r.liked === true, date: typeof r.date === "string" ? r.date.slice(0, 10) : null }
          : null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null),
    meanRating: typeof body.meanRating === "number" && body.meanRating > 0 && body.meanRating <= 5 ? body.meanRating : undefined,
    genres: nums(body.genres, 2),
    maxRuntime: Number.isInteger(body.maxRuntime) ? (body.maxRuntime as number) : undefined,
    era: typeof body.era === "string" && body.era in PICK_ERAS ? (body.era as PickRequest["era"]) : undefined,
    region: typeof body.region === "string" && /^[A-Z]{2}$/.test(body.region) ? body.region : undefined,
    services: nums(body.services, 30),
    exclude: nums(body.exclude, 500),
    passed: nums(body.passed, 40),
    excludeTitles: Array.isArray(body.excludeTitles) ? body.excludeTitles.filter((t) => typeof t === "string").slice(0, 10000) : [],
    seed: Number.isInteger(body.seed) ? (body.seed as number) : undefined,
  };
  try {
    return NextResponse.json(await letterboxdPick(request));
  } catch (e) {
    if (e instanceof TmdbConfigError) return NextResponse.json({ error: e.message }, { status: 500 });
    if (e instanceof TmdbBusyError) return NextResponse.json({ error: e.message }, { status: 503 });
    console.error(e);
    return NextResponse.json({ error: "Couldn't reach TMDB. Try again in a moment." }, { status: 502 });
  }
}
