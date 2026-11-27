import { NextResponse } from "next/server";

// GET /api/letterboxd?user=NAME → the member's recent public diary entries from their RSS feed.
// Browsers can't read letterboxd.com directly (CORS), so this relays only the public feed.
// Nothing is stored.

interface FeedFilm {
  title: string;
  year: string | null;
  rating: number | null;
  date: string | null;
  tmdbId: number | null;
}

const tag = (item: string, name: string) => {
  const m = item.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`));
  return m ? m[1].replace(/^<!\[CDATA\[|\]\]>$/g, "").trim() : null;
};

const decode = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'");

export async function GET(req: Request) {
  const user = new URL(req.url).searchParams.get("user")?.trim() ?? "";
  if (!/^[A-Za-z0-9_]{1,40}$/.test(user)) {
    return NextResponse.json({ error: "That doesn't look like a Letterboxd username." }, { status: 400 });
  }

  let xml: string;
  try {
    const res = await fetch(`https://letterboxd.com/${user}/rss/`, {
      headers: { accept: "application/rss+xml, application/xml" },
      next: { revalidate: 60 * 15 },
    });
    if (res.status === 404) {
      return NextResponse.json({ error: `No Letterboxd member called “${user}”.` }, { status: 404 });
    }
    if (!res.ok) throw new Error(`Letterboxd responded ${res.status}`);
    xml = await res.text();
  } catch (err) {
    return NextResponse.json({ error: `Couldn't reach Letterboxd: ${(err as Error).message}` }, { status: 502 });
  }

  const films: FeedFilm[] = [];
  for (const [, item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const title = tag(item, "letterboxd:filmTitle");
    if (!title) continue; // lists and other non-film entries
    const rating = Number(tag(item, "letterboxd:memberRating"));
    const tmdbId = Number(tag(item, "tmdb:movieId"));
    films.push({
      title: decode(title),
      year: tag(item, "letterboxd:filmYear"),
      rating: Number.isFinite(rating) && rating > 0 ? rating : null,
      date: tag(item, "letterboxd:watchedDate"),
      tmdbId: Number.isInteger(tmdbId) && tmdbId > 0 ? tmdbId : null,
    });
  }
  return NextResponse.json({ films });
}
