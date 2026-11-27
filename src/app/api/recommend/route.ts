import { NextResponse } from "next/server";
import { DEFAULT_WEIGHTS, recommend, type Weights } from "@/lib/recommend";
import { TmdbConfigError } from "@/lib/tmdb";

const MAX_SEEDS = 10;

function clampWeights(input: unknown): Weights {
  const w = { ...DEFAULT_WEIGHTS };
  if (input && typeof input === "object") {
    for (const key of Object.keys(w) as (keyof Weights)[]) {
      const v = (input as Record<string, unknown>)[key];
      if (typeof v === "number" && Number.isFinite(v)) w[key] = Math.max(0, Math.min(3, v));
    }
  }
  return w;
}

export async function POST(req: Request) {
  let body: { ids?: unknown; weights?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const ids = Array.isArray(body.ids)
    ? [...new Set(body.ids.filter((x): x is number => Number.isInteger(x) && x > 0))].slice(0, MAX_SEEDS)
    : [];
  if (ids.length === 0) {
    return NextResponse.json({ error: "Pick at least one movie" }, { status: 400 });
  }

  try {
    const results = await recommend(ids, clampWeights(body.weights));
    return NextResponse.json({ results });
  } catch (err) {
    const status = err instanceof TmdbConfigError ? 500 : 502;
    return NextResponse.json({ error: (err as Error).message }, { status });
  }
}
