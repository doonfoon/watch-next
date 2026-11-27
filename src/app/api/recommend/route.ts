import { NextResponse } from "next/server";
import { DEFAULT_WEIGHTS, recommend, type Weights } from "@/lib/recommend";
import { TmdbConfigError } from "@/lib/tmdb";

// Steering makes two Claude calls on top of the TMDB lookups.
export const maxDuration = 60;

const MAX_LOVED = 10;
const MAX_HATED = 5;
const MAX_MODIFIER = 200;

function ids(input: unknown, max: number): number[] {
  return Array.isArray(input)
    ? [...new Set(input.filter((x): x is number => Number.isInteger(x) && x > 0))].slice(0, max)
    : [];
}

function rating(input: unknown, max: number): number | undefined {
  return typeof input === "number" && Number.isFinite(input) && input > 0 ? Math.min(max, input) : undefined;
}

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
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // `ids` is accepted as an alias for `loved` (v1 API).
  const loved = ids(body.loved ?? body.ids, MAX_LOVED);
  const hated = ids(body.hated, MAX_HATED).filter((id) => !loved.includes(id));
  if (loved.length === 0) {
    return NextResponse.json({ error: "Add at least one movie you love" }, { status: 400 });
  }

  try {
    const response = await recommend({
      loved,
      hated,
      weights: clampWeights(body.weights),
      modifier: typeof body.modifier === "string" ? body.modifier.slice(0, MAX_MODIFIER) : undefined,
      minImdb: rating(body.minImdb, 10),
      minTmdb: rating(body.minTmdb, 10),
    });
    return NextResponse.json(response);
  } catch (err) {
    console.error(err);
    const status = err instanceof TmdbConfigError ? 500 : 502;
    return NextResponse.json({ error: (err as Error).message }, { status });
  }
}
