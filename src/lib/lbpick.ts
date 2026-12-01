// Letterboxd pick: one movie for tonight, chosen from the viewer's own Letterboxd export.
//
// Two sources:
//  - "watchlist": something they already saved. We match a shuffled slice of the watchlist to
//    TMDB, drop what fails the filters, and rank the rest by quality and fit with their taste.
//  - "new": something they haven't logged. Each highly rated film "votes" for TMDB's
//    recommendations of it, weighted by the stars given (item-based collaborative filtering);
//    the films recommended by the most favourites win.
//
// Their favourites (4★+ and likes) shape both: they supply the votes, and a watchlist film that
// several favourites point to gets a boost and a "because you loved…" reason.

import { getImdbRating, omdbEnabled } from "./omdb";
import { buildCard, providerCanon, whereToWatch, type Recommendation } from "./recommend";
import { inTitleSet, normalizeTitle } from "./titles";
import { GENRES, getMovieDetails, searchMovies, type MovieDetails, type MovieSummary } from "./tmdb";

export type PickSource = "watchlist" | "new";
export type PickEra = "classic" | "8090" | "2000s" | "recent";

export const PICK_ERAS: Record<PickEra, [number, number]> = {
  classic: [0, 1979],
  "8090": [1980, 1999],
  "2000s": [2000, 2014],
  recent: [2015, 9999],
};

export interface PickFilm {
  title: string;
  year: string | null;
}

export interface PickRequest {
  source: PickSource;
  watchlist?: (PickFilm & { added?: string | null })[];
  /** Rated or liked films, best first. Only 3.5★+ are used. */
  favorites?: (PickFilm & { rating: number })[];
  genres?: number[];
  /** Minutes. */
  maxRuntime?: number;
  era?: PickEra;
  region?: string;
  services?: number[];
  /** TMDB ids already shown or marked seen. */
  exclude?: number[];
  /** "title|year" keys of watched films. */
  excludeTitles?: string[];
  /** Changes on each "pick again" so the watchlist sample and tie-breaks vary. */
  seed?: number;
}

export interface PickResult {
  pick: Recommendation | null;
  alternates: Recommendation[];
  notes: string[];
  /** How many of the watchlist/candidates we looked at, for the "out of N" line. */
  considered: number;
}

const MAX_FAVORITES = 24;
const WATCHLIST_SAMPLE = 48;
const NEW_CANDIDATES = 30;

function rng(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(xs: T[], rand: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const idx = i++;
        out[idx] = await fn(items[idx]);
      }
    }),
  );
  return out;
}

const yearOf = (d?: string | null) => (d ? Number(d.slice(0, 4)) : 0);

/** Find a Letterboxd film on TMDB: same title and year beats close year beats first hit. */
export async function matchFilm(f: PickFilm): Promise<MovieSummary | null> {
  try {
    const hits = await searchMovies(f.title);
    if (!hits.length) return null;
    const want = normalizeTitle(f.title);
    const y = Number(f.year) || 0;
    const score = (m: MovieSummary) => {
      const sameTitle = normalizeTitle(m.title) === want || normalizeTitle(m.original_title ?? "") === want;
      const dy = y ? Math.abs(yearOf(m.release_date) - y) : 3;
      return (sameTitle ? 10 : 0) + (dy === 0 ? 6 : dy === 1 ? 4 : dy <= 3 ? 1 : -4) + Math.min(2, Math.log10((m.vote_count ?? 0) + 1) / 2);
    };
    const best = [...hits].sort((a, b) => score(b) - score(a))[0];
    return score(best) >= 8 ? best : null;
  } catch {
    return null;
  }
}

/** 0–100: well rated with enough votes to trust it. */
function quality(m: { vote_average?: number; vote_count?: number }): number {
  const va = m.vote_average ?? 0;
  const votes = m.vote_count ?? 0;
  return Math.max(0, Math.min(100, 45 + (va - 6.3) * 14 + Math.min(12, Math.log10(votes + 1) * 3)));
}

const stars = (r: number) => "★".repeat(Math.floor(r)) + (r % 1 ? "½" : "");

function passes(d: MovieDetails, req: PickRequest, genreIds: number[]): string | null {
  if (genreIds.length && !genreIds.every((g) => d.genres?.some((x) => x.id === g))) return "genre";
  if (req.maxRuntime && (!d.runtime || d.runtime > req.maxRuntime)) return "runtime";
  if (req.era) {
    const [lo, hi] = PICK_ERAS[req.era];
    const y = yearOf(d.release_date);
    if (y < lo || y > hi) return "era";
  }
  return null;
}

function sinceLine(added?: string | null): string | null {
  if (!added) return null;
  const days = (Date.now() - Date.parse(added)) / 86_400_000;
  if (!Number.isFinite(days) || days < 0) return null;
  if (days < 45) return "Added to your watchlist recently";
  const months = Math.round(days / 30.4);
  if (months < 18) return `On your watchlist for ${months} months`;
  return `On your watchlist for ${Math.round(days / 365)} years`;
}

export async function letterboxdPick(req: PickRequest): Promise<PickResult> {
  const notes: string[] = [];
  const rand = rng(req.seed ?? Date.now());
  const genreIds = (req.genres ?? []).filter((g) => GENRES.some((x) => x.id === g)).slice(0, 2);
  const exclude = new Set(req.exclude ?? []);
  const watched = new Set(req.excludeTitles ?? []);
  const services = new Set(req.region ? (req.services ?? []) : []);

  // Favourites, matched to TMDB with their recommendations attached: the taste signal.
  // The best-rated dozen always count; the rest are a random draw, so big diaries still vary.
  const allFavs = (req.favorites ?? []).filter((f) => f.rating >= 3.5);
  const favs = [...allFavs.slice(0, 12), ...shuffle(allFavs.slice(12), rand)].slice(0, MAX_FAVORITES);
  const [canon, favDetails] = await Promise.all([
    providerCanon(req.region),
    mapLimit(favs, 8, async (f) => {
      const m = await matchFilm(f);
      const d = m ? await getMovieDetails(m.id, ["recommendations"]).catch(() => null) : null;
      return d ? { fav: f, d } : null;
    }),
  ]);
  const favourites = favDetails.filter((x): x is NonNullable<typeof x> => x !== null);
  const favIds = new Set(favourites.map((x) => x.d.id));

  // votes[id] = how strongly the viewer's favourites point at a film, and which ones do.
  const votes = new Map<number, { score: number; from: { title: string; rating: number }[]; summary: MovieSummary }>();
  for (const { fav, d } of favourites) {
    // Favourites in the chosen genre count double: they say more about tonight's mood.
    const inGenre = genreIds.length && genreIds.some((g) => d.genres?.some((x) => x.id === g));
    const weight = (fav.rating - 3) * (inGenre ? 2 : 1);
    for (const [rank, r] of (d.recommendations?.results ?? []).slice(0, 20).entries()) {
      const v = votes.get(r.id) ?? { score: 0, from: [], summary: r };
      v.score += weight * (1 - rank / 30);
      if (v.from.length < 3 || weight > 1) v.from.push({ title: d.title, rating: fav.rating });
      votes.set(r.id, v);
    }
  }

  const isWatched = (m: { title: string; original_title?: string; release_date?: string }) => {
    const y = m.release_date?.slice(0, 4) ?? null;
    return watched.size > 0 && (inTitleSet(watched, m.title, y) || (m.original_title ? inTitleSet(watched, m.original_title, y) : false));
  };

  const watchlistKeys = new Set((req.watchlist ?? []).map((f) => `${normalizeTitle(f.title)}|${f.year ?? ""}`));

  type Cand = { d: MovieDetails; score: number; reasons: string[] };
  const cands: Cand[] = [];
  const rejected: Record<string, number> = {};
  let considered = 0;

  const because = (id: number): string | null => {
    const v = votes.get(id);
    if (!v || !v.from.length) return null;
    const top = [...v.from].sort((a, b) => b.rating - a.rating).slice(0, 2);
    return `Because you loved ${top.map((f) => `${f.title} (${stars(f.rating)})`).join(" and ")}`;
  };

  if (req.source === "watchlist") {
    const list = req.watchlist ?? [];
    if (!list.length) return { pick: null, alternates: [], notes: ["Your watchlist is empty in this export."], considered: 0 };
    // Look at a fresh random slice each time, so "pick again" can reach the whole list.
    const sample = shuffle(list, rand).slice(0, WATCHLIST_SAMPLE);
    const matched = await mapLimit(sample, 8, async (f) => {
      const m = await matchFilm(f);
      if (!m || exclude.has(m.id)) return null;
      const d = await getMovieDetails(m.id).catch(() => null);
      return d ? { d, added: f.added ?? null } : null;
    });
    for (const x of matched) {
      if (!x) continue;
      considered++;
      const why = passes(x.d, req, genreIds);
      if (why) {
        rejected[why] = (rejected[why] ?? 0) + 1;
        continue;
      }
      const v = votes.get(x.d.id);
      const reasons = [because(x.d.id), sinceLine(x.added)].filter((r): r is string => Boolean(r));
      // Taste fit matters most; quality breaks ties; a little randomness keeps rerolls fresh.
      cands.push({ d: x.d, score: (v ? Math.min(40, v.score * 6) : 0) + quality(x.d) * 0.6 + rand() * 18, reasons });
    }
  } else {
    if (!favourites.length) {
      return {
        pick: null,
        alternates: [],
        notes: ["We need some star ratings or likes from your export to find something new. Re-import your Letterboxd data."],
        considered: 0,
      };
    }
    const ranked = [...votes.entries()]
      .filter(([id, v]) => !favIds.has(id) && !exclude.has(id) && !isWatched(v.summary) && (v.summary.vote_count ?? 0) >= 300)
      .sort((a, b) => b[1].score - a[1].score)
      .slice(0, NEW_CANDIDATES * 2);
    // Quick filters on the summary before paying for details.
    const pre = ranked.filter(([, v]) => {
      if (genreIds.length && !genreIds.every((g) => v.summary.genre_ids?.includes(g))) return false;
      if (req.era) {
        const [lo, hi] = PICK_ERAS[req.era];
        const y = yearOf(v.summary.release_date);
        if (y < lo || y > hi) return false;
      }
      return true;
    });
    const details = await mapLimit(pre.slice(0, NEW_CANDIDATES), 8, ([id]) => getMovieDetails(id).catch(() => null));
    details.forEach((d, i) => {
      if (!d) return;
      considered++;
      const why = passes(d, req, genreIds);
      if (why) {
        rejected[why] = (rejected[why] ?? 0) + 1;
        return;
      }
      const v = pre[i][1];
      const saved = inTitleSet(watchlistKeys, d.title, d.release_date?.slice(0, 4));
      cands.push({
        d,
        // Already on their watchlist: a small nudge, since they wanted it once.
        score: Math.min(60, v.score * 6) + quality(d) * 0.4 + rand() * 12 + (saved ? 6 : 0),
        reasons: [because(d.id), saved ? "It's on your watchlist too" : null].filter((r): r is string => Boolean(r)),
      });
    });
  }

  // Where to watch (and the "only my services" filter) last, on the ranked list.
  cands.sort((a, b) => b.score - a.score);
  const results: Recommendation[] = [];
  let offService = 0;
  for (const c of cands) {
    if (results.length >= 4) break;
    const watch = whereToWatch(c.d, req.region, canon);
    if (services.size && !(watch?.stream ?? []).some((p) => services.has(p.id))) {
      offService++;
      continue;
    }
    results.push(buildCard(c.d, { score: Math.round(c.score), reasons: c.reasons.length ? c.reasons : [], imdbRating: null, watch }));
  }

  // IMDb for the winner only (OMDb's free key allows 1,000 lookups a day).
  if (results[0] && omdbEnabled()) {
    const d = cands.find((c) => c.d.id === results[0].id)!.d;
    results[0] = { ...results[0], imdbRating: await getImdbRating(d.imdb_id).catch(() => null) };
  }

  if (!results.length) {
    const parts = [
      rejected.genre && "genre",
      rejected.runtime && "length",
      rejected.era && "era",
      offService && "streaming services",
    ].filter(Boolean);
    notes.push(
      parts.length
        ? `Nothing matched your ${parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0]} filter${parts.length > 1 ? "s" : ""}${req.source === "watchlist" ? " in this batch" : ""}. Try loosening one.`
        : "We couldn't find a pick this time. Try again or loosen a filter.",
    );
  }
  if (favs.length && !favourites.length) notes.push("We couldn't match your rated films on TMDB, so this pick isn't tailored.");
  return { pick: results[0] ?? null, alternates: results.slice(1), notes, considered };
}
