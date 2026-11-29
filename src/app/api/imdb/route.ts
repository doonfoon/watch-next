import { NextResponse } from "next/server";
import { getImdbRating, omdbEnabled, omdbLimited } from "@/lib/omdb";

/**
 * GET /api/imdb?ids=tt0113277,tt0110912 → { ratings: { tt0113277: 8.3, … }, limited }
 * Used by Swipe hunt to look up ratings only for the cards actually on screen.
 */
export async function GET(req: Request) {
  const ids = (new URL(req.url).searchParams.get("ids") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => /^tt\d{5,10}$/.test(s))
    .slice(0, 8);
  if (!omdbEnabled()) return NextResponse.json({ ratings: {}, limited: false, enabled: false });
  const ratings: Record<string, number | null> = {};
  await Promise.all(
    ids.map(async (id) => {
      ratings[id] = await getImdbRating(id);
    }),
  );
  return NextResponse.json({ ratings, limited: omdbLimited(), enabled: true });
}
