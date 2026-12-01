// Letterboxd pick: one movie for tonight, chosen from the viewer's own Letterboxd export.
//
// The engine is a hybrid recommender built from three signals:
//
// 1. Personal taste weights. Stars mean different things to different people (some rate
//    everything 4★), so each rating is centred on the viewer's own average: a 4★ from a harsh
//    rater counts more than a 4★ from a generous one, and films rated below their average count
//    *against* what they resemble. Recent ratings weigh a little more than old ones.
//
// 2. Content profile. From every rated film we collect its directors, lead cast, TMDB keywords,
//    genres and decade, each carrying the film's taste weight. A candidate scores by how much of
//    that profile it shares: directors and keywords count most, genres least (nearly everything
//    is a drama). This is what can rank a watchlist film nobody "recommended", and it gives
//    specific reasons ("From Michael Mann, director of Heat and Collateral").
//
// 3. Collaborative votes. TMDB's "recommendations" for each rated film are votes, weighted by
//    the taste weight and by rank in that list; disliked films vote against. Votes are damped by
//    popularity so blockbusters don't win just by being recommended next to everything.
//
// Final score = votes + profile + a little quality, each normalised over the candidates. The pick
// is drawn from the top few by a softmax (so "pick again" varies but stays good), and the
// runners-up are chosen to differ from the pick and each other (MMR).

import { getImdbRating, omdbEnabled } from "./omdb";
import { buildCard, META_KEYWORDS, providerCanon, whereToWatch, type Recommendation } from "./recommend";
import { inTitleSet, normalizeTitle } from "./titles";
import { discover, GENRES, getMovieDetails, searchMovies, type MovieDetails, type MovieSummary } from "./tmdb";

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

export interface RatedPickFilm extends PickFilm {
  rating: number;
  liked?: boolean;
  /** When it was rated, YYYY-MM-DD. */
  date?: string | null;
}

export interface PickRequest {
  source: PickSource;
  watchlist?: (PickFilm & { added?: string | null })[];
  /** A sample of rated/liked films: the best ones plus the worst ones. */
  rated?: RatedPickFilm[];
  /** The viewer's average star rating over their whole export. */
  meanRating?: number;
  genres?: number[];
  /** Minutes. */
  maxRuntime?: number;
  era?: PickEra;
  region?: string;
  services?: number[];
  /** TMDB ids already shown or marked seen. */
  exclude?: number[];
  /** Films shown this session that the viewer moved past (picks and runners-up). Mild negative
   *  feedback: steer away from what they share, without forgetting overall taste. */
  passed?: number[];
  /** "title|year" keys of watched films. */
  excludeTitles?: string[];
  /** Changes on each "pick again" so samples and the final draw vary. */
  seed?: number;
}

export interface PickResult {
  pick: Recommendation | null;
  alternates: Recommendation[];
  notes: string[];
  considered: number;
}

const LOVED_ALWAYS = 14; // best-rated films always used
const LOVED_SAMPLED = 16; // plus a random draw of other films they rated above average
const DISLIKED = 8;
const WATCHLIST_SAMPLE = 48;
const NEW_CANDIDATES = 40;

/**
 * TMDB keywords so common they say little about taste ("murder" is on thousands of films).
 * They still count a little in the profile, but never become a reason.
 */
const GENERIC_KEYWORDS = new Set([
  "murder", "death", "love", "friendship", "revenge", "violence", "police", "family", "betrayal", "money",
  "husband wife relationship", "father son relationship", "mother daughter relationship", "father daughter relationship",
  "mother son relationship", "brother brother relationship", "sister sister relationship", "brother sister relationship",
  "new york city", "los angeles, california", "london, england", "paris, france", "small town", "suburb",
  "love affair", "romance", "dying and death", "male friendship", "female friendship", "teenager", "high school",
  "coming of age", "kidnapping", "investigation", "detective", "dark comedy", "duringcreditsstinger", "woman director",
  "gun", "shootout", "car crash", "explosion", "drugs", "alcohol", "sex", "nudity", "dream", "loss of loved one",
  "survival", "escape", "hostage", "lawyer", "prison", "corruption", "blackmail", "journalist", "doctor", "nurse",
  "satire", "parody", "biography", "historical figure", "based on true story", "period drama", "neo-noir", "film noir",
]);

/** How much each kind of shared feature says about taste. */
const FEATURE_WEIGHT = { d: 2.4, c: 1.1, k: 1.0, g: 0.35, y: 0.3 } as const;
type FeatureKind = keyof typeof FEATURE_WEIGHT;

/* ------------------------------------------------------------------ helpers */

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
const stars = (r: number) => "★".repeat(Math.floor(r)) + (r % 1 ? "½" : "");
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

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

/** 0–1: well rated with enough votes to trust it. */
function quality(m: { vote_average?: number; vote_count?: number }): number {
  const va = m.vote_average ?? 0;
  const votes = m.vote_count ?? 0;
  return Math.max(0, Math.min(1, (45 + (va - 6.3) * 14 + Math.min(12, Math.log10(votes + 1) * 3)) / 100));
}

function passes(d: MovieDetails, req: PickRequest, genreIds: number[]): string | null {
  if (genreIds.length && !genreIds.every((g) => d.genres?.some((x) => x.id === g))) return "genre";
  if (req.maxRuntime && (!d.runtime || d.runtime > req.maxRuntime)) return "length";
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

/* --------------------------------------------------------------- features */

type Feature = { key: string; kind: FeatureKind; label: string };

function featuresOf(d: MovieDetails): Feature[] {
  const out: Feature[] = [];
  for (const c of d.credits?.crew ?? []) if (c.job === "Director") out.push({ key: `d${c.id}`, kind: "d", label: c.name });
  for (const c of [...(d.credits?.cast ?? [])].sort((a, b) => a.order - b.order).slice(0, 4)) out.push({ key: `c${c.id}`, kind: "c", label: c.name });
  for (const k of (d.keywords?.keywords ?? []).filter((k) => !META_KEYWORDS.has(k.name.toLowerCase())).slice(0, 14)) {
    out.push({ key: `k${k.id}`, kind: "k", label: k.name });
  }
  for (const g of d.genres ?? []) out.push({ key: `g${g.id}`, kind: "g", label: g.name });
  const y = yearOf(d.release_date);
  if (y) out.push({ key: `y${Math.floor(y / 10)}`, kind: "y", label: `${Math.floor(y / 10) * 10}s` });
  return out;
}

/** Profile entry: summed taste weight plus the rated films that contributed it (for reasons). */
type ProfileEntry = { w: number; n: number; films: { title: string; rating: number; w: number }[] };

/* ------------------------------------------------------------------ engine */

export async function letterboxdPick(req: PickRequest): Promise<PickResult> {
  const notes: string[] = [];
  const rand = rng(req.seed ?? Date.now());
  const genreIds = (req.genres ?? []).filter((g) => GENRES.some((x) => x.id === g)).slice(0, 2);
  const exclude = new Set([...(req.exclude ?? []), ...(req.passed ?? [])]);
  const watched = new Set(req.excludeTitles ?? []);
  const services = new Set(req.region ? (req.services ?? []) : []);

  /* 1. Taste weights, centred on the viewer's own average and favouring recent ratings. */
  const ratedIn = (req.rated ?? []).filter((f) => f.rating > 0);
  const mean = req.meanRating && req.meanRating > 0 ? req.meanRating : ratedIn.reduce((a, f) => a + f.rating, 0) / Math.max(1, ratedIn.length) || 3.5;
  const weightOf = (f: RatedPickFilm) => {
    const centred = f.rating - mean + (f.liked ? 0.35 : 0);
    const ageYears = f.date ? (Date.now() - Date.parse(f.date)) / 31_557_600_000 : 2;
    const recency = Number.isFinite(ageYears) ? 0.65 + 0.35 * Math.exp(-Math.max(0, ageYears) / 3) : 0.8;
    return Math.max(-2, Math.min(2.5, centred)) * recency;
  };
  const byRating = [...ratedIn].sort((a, b) => b.rating + (b.liked ? 0.3 : 0) - (a.rating + (a.liked ? 0.3 : 0)));
  const above = byRating.filter((f) => weightOf(f) > 0.15);
  const loved = [...above.slice(0, LOVED_ALWAYS), ...shuffle(above.slice(LOVED_ALWAYS), rand).slice(0, LOVED_SAMPLED)];
  const disliked = byRating.filter((f) => weightOf(f) < -0.6).slice(-DISLIKED);
  const sample = [...loved, ...disliked];

  const [canon, ratedDetails] = await Promise.all([
    providerCanon(req.region),
    mapLimit(sample, 8, async (f) => {
      const m = await matchFilm(f);
      const d = m ? await getMovieDetails(m.id, ["recommendations"]).catch(() => null) : null;
      return d ? { f, d, w: weightOf(f) } : null;
    }),
  ]);
  const rated = ratedDetails.filter((x): x is NonNullable<typeof x> => x !== null);
  const ratedIds = new Set(rated.map((x) => x.d.id));
  const lovedCount = rated.filter((x) => x.w > 0).length;

  /* 2. Content profile. */
  const profile = new Map<string, ProfileEntry>();
  const labels = new Map<string, Feature>();
  for (const { f, d, w } of rated) {
    for (const ft of featuresOf(d)) {
      labels.set(ft.key, ft);
      const e = profile.get(ft.key) ?? { w: 0, n: 0, films: [] };
      e.w += w;
      e.n++;
      e.films.push({ title: d.title, rating: f.rating, w });
      profile.set(ft.key, e);
    }
  }
  // Features that turn up in most of their films (a favourite genre) are less telling than rare,
  // repeated ones (a director): shrink by how common they are among everything rated.
  const total = Math.max(1, rated.length);
  const contentOf = (d: MovieDetails) => {
    let s = 0;
    const hits: { ft: Feature; e: ProfileEntry; contrib: number }[] = [];
    const feats = featuresOf(d);
    for (const ft of feats) {
      const e = profile.get(ft.key);
      if (!e) continue;
      const commonness = e.n / total;
      const generic = ft.kind === "k" && GENERIC_KEYWORDS.has(ft.label.toLowerCase());
      const contrib = e.w * FEATURE_WEIGHT[ft.kind] * (1 - 0.6 * commonness) * (generic ? 0.35 : 1);
      s += contrib;
      hits.push({ ft, e, contrib });
    }
    return { score: s / Math.sqrt(Math.max(4, feats.length)), hits };
  };

  // Films they skipped this session push the profile gently away from what those films share
  // (if all four were bleak crime films, tonight probably isn't a crime night).
  const passedIds = (req.passed ?? []).slice(-16);
  const passedDetails = (await mapLimit(passedIds, 8, (id) => getMovieDetails(id).catch(() => null))).filter(
    (d): d is MovieDetails => d !== null,
  );
  const PASS_WEIGHT = -0.45;
  for (const d of passedDetails) {
    for (const ft of featuresOf(d)) {
      if (ft.kind === "y") continue;
      const e = profile.get(ft.key) ?? { w: 0, n: 0, films: [] };
      e.w += PASS_WEIGHT;
      profile.set(ft.key, e); // n unchanged: passes shouldn't make a feature look common
    }
  }

  /* 3. Collaborative votes from TMDB recommendations. */
  const votes = new Map<number, { score: number; from: { title: string; rating: number; w: number }[]; summary: MovieSummary }>();
  for (const { f, d, w } of rated) {
    const inGenre = genreIds.length > 0 && genreIds.some((g) => d.genres?.some((x) => x.id === g));
    const weight = w * (inGenre && w > 0 ? 1.6 : 1);
    for (const [rank, r] of (d.recommendations?.results ?? []).slice(0, 20).entries()) {
      const v = votes.get(r.id) ?? { score: 0, from: [], summary: r };
      v.score += weight * (1 - rank / 30);
      if (w > 0) v.from.push({ title: d.title, rating: f.rating, w });
      votes.set(r.id, v);
    }
  }
  // Popular films get recommended next to everything; damp them so the vote means something.
  const voteOf = (id: number) => {
    const v = votes.get(id);
    if (!v) return 0;
    return v.score / (1 + 0.12 * Math.log10((v.summary.vote_count ?? 0) + 10));
  };

  const isWatched = (m: { title: string; original_title?: string; release_date?: string }) => {
    const y = m.release_date?.slice(0, 4) ?? null;
    return watched.size > 0 && (inTitleSet(watched, m.title, y) || (m.original_title ? inTitleSet(watched, m.original_title, y) : false));
  };
  const watchlistKeys = new Set((req.watchlist ?? []).map((f) => `${normalizeTitle(f.title)}|${f.year ?? ""}`));

  /* Gather candidates. */
  type Cand = { d: MovieDetails; added: string | null; vote: number; content: ReturnType<typeof contentOf> };
  const cands: Cand[] = [];
  const rejected: Record<string, number> = {};
  let considered = 0;
  const consider = (d: MovieDetails, added: string | null) => {
    considered++;
    const why = passes(d, req, genreIds);
    if (why) {
      rejected[why] = (rejected[why] ?? 0) + 1;
      return;
    }
    cands.push({ d, added, vote: voteOf(d.id), content: contentOf(d) });
  };

  if (req.source === "watchlist") {
    const wl = req.watchlist ?? [];
    if (!wl.length) return { pick: null, alternates: [], notes: ["Your watchlist is empty in this export."], considered: 0 };
    const sampleWl = shuffle(wl, rand).slice(0, WATCHLIST_SAMPLE);
    const matched = await mapLimit(sampleWl, 8, async (f) => {
      const m = await matchFilm(f);
      if (!m || exclude.has(m.id) || ratedIds.has(m.id)) return null;
      const d = await getMovieDetails(m.id).catch(() => null);
      return d ? { d, added: f.added ?? null } : null;
    });
    for (const x of matched) if (x) consider(x.d, x.added);
  } else {
    if (!lovedCount) {
      return {
        pick: null,
        alternates: [],
        notes: ["We need some star ratings or likes from your export to find something new. Re-import your Letterboxd data."],
        considered: 0,
      };
    }
    const pre = [...votes.entries()]
      .filter(([id, v]) => !ratedIds.has(id) && !exclude.has(id) && !isWatched(v.summary) && (v.summary.vote_count ?? 0) >= 300)
      .filter(([, v]) => !genreIds.length || genreIds.every((g) => v.summary.genre_ids?.includes(g)))
      .filter(([, v]) => {
        if (!req.era) return true;
        const [lo, hi] = PICK_ERAS[req.era];
        const y = yearOf(v.summary.release_date);
        return y >= lo && y <= hi;
      })
      .sort((a, b) => voteOf(b[0]) - voteOf(a[0]))
      .filter(([id]) => voteOf(id) > 0)
      .slice(0, NEW_CANDIDATES);
    // Favourites rarely cover every genre. When they point to too little here, top up with the
    // genre's best-loved films; the taste profile (directors, cast, themes) still ranks them.
    let extra: MovieSummary[] = [];
    if (pre.length < 8) {
      const [lo, hi] = req.era ? PICK_ERAS[req.era] : [undefined, undefined];
      const opts = { genreIds, genresAll: true, minVotes: 800, minYear: lo || undefined, maxYear: hi && hi < 9999 ? hi : undefined };
      const pages = await Promise.all([
        discover({ ...opts, sortBy: "vote_count.desc", page: 1 }).catch(() => []),
        discover({ ...opts, sortBy: "vote_average.desc", page: 1 }).catch(() => []),
      ]);
      const have = new Set(pre.map(([id]) => id));
      extra = shuffle(
        pages.flat().filter((m) => !have.has(m.id) && !ratedIds.has(m.id) && !exclude.has(m.id) && !isWatched(m)),
        rand,
      ).slice(0, NEW_CANDIDATES - pre.length);
      extra = [...new Map(extra.map((m) => [m.id, m])).values()];
    }
    const details = await mapLimit([...pre.map(([id]) => id), ...extra.map((m) => m.id)], 8, (id) => getMovieDetails(id).catch(() => null));
    for (const d of details) if (d) consider(d, null);
  }

  /* Score: each signal normalised over the candidates, then blended. */
  const maxOf = (xs: number[]) => Math.max(1e-6, ...xs);
  const vMax = maxOf(cands.map((c) => c.vote));
  const cMax = maxOf(cands.map((c) => Math.abs(c.content.score)));
  const mix = req.source === "watchlist" ? { v: 0.35, c: 0.5, q: 0.15 } : { v: 0.5, c: 0.35, q: 0.15 };
  // Their usual level: the TMDB rating of films they love. Someone whose five-stars mostly sit
  // above 8 gets a gentle nudge towards acclaimed films; anything at or above their level is fine.
  // Kept small on purpose: plenty of people love a 6.5 cult film.
  const lovedTmdb = rated.filter((x) => x.w > 0 && (x.d.vote_count ?? 0) > 50).map((x) => ({ va: x.d.vote_average ?? 0, w: x.w }));
  const level = lovedTmdb.length >= 3 ? lovedTmdb.reduce((a, x) => a + x.va * x.w, 0) / lovedTmdb.reduce((a, x) => a + x.w, 0) : null;
  const levelFit = (d: MovieDetails) => {
    if (level === null) return 0;
    const gap = level - 0.3 - (d.vote_average ?? 0); // a little leeway below their average
    return gap <= 0 ? 0 : -Math.min(1, gap / 1.5);
  };
  const LEVEL_WEIGHT = 0.1;
  const scored = cands
    .map((c) => {
      const saved = req.source === "new" && inTitleSet(watchlistKeys, c.d.title, c.d.release_date?.slice(0, 4));
      const s =
        mix.v * (c.vote / vMax) + mix.c * (c.content.score / cMax) + mix.q * quality(c.d) + LEVEL_WEIGHT * levelFit(c.d) + (saved ? 0.05 : 0);
      return { ...c, s, saved };
    })
    .sort((a, b) => b.s - a.s);

  /* Where to watch filter, on the ranked list. */
  let offService = 0;
  const eligible: (typeof scored[number] & { watch: ReturnType<typeof whereToWatch> })[] = [];
  for (const c of scored) {
    if (eligible.length >= 12) break;
    const watch = whereToWatch(c.d, req.region, canon);
    if (services.size && !(watch?.stream ?? []).some((p) => services.has(p.id))) {
      offService++;
      continue;
    }
    eligible.push({ ...c, watch });
  }

  if (!eligible.length) {
    const parts = [rejected.genre && "genre", rejected.length && "length", rejected.era && "era", offService && "streaming services"].filter(
      (x): x is string => Boolean(x),
    );
    notes.push(
      parts.length
        ? `Nothing matched your ${list(parts)} filter${parts.length > 1 ? "s" : ""}${req.source === "watchlist" ? " in this batch" : ""}. Try loosening one.`
        : "We couldn't find a pick this time. Try again or loosen a filter.",
    );
    return { pick: null, alternates: [], notes, considered };
  }

  /* The pick: softmax draw from the top five, so rerolls vary but stay strong. */
  const top = eligible.slice(0, 5);
  const temp = 0.06;
  const ws = top.map((c) => Math.exp((c.s - top[0].s) / temp));
  let r = rand() * ws.reduce((a, b) => a + b, 0);
  let pickIdx = 0;
  for (; pickIdx < ws.length - 1; pickIdx++) {
    r -= ws[pickIdx];
    if (r <= 0) break;
  }
  const chosen = [eligible[pickIdx]];

  /* Runners-up: good, but different from what's already chosen (maximal marginal relevance). */
  const keysOf = new Map(eligible.map((c) => [c.d.id, new Set(featuresOf(c.d).filter((f) => f.kind !== "y").map((f) => f.key))]));
  const sim = (a: number, b: number) => {
    const A = keysOf.get(a)!;
    const B = keysOf.get(b)!;
    let inter = 0;
    for (const k of A) if (B.has(k)) inter++;
    return inter / Math.max(1, A.size + B.size - inter);
  };
  while (chosen.length < 4) {
    let best: (typeof eligible)[number] | null = null;
    let bestVal = -Infinity;
    for (const c of eligible) {
      if (chosen.includes(c)) continue;
      const val = c.s - 0.35 * Math.max(...chosen.map((x) => sim(x.d.id, c.d.id)));
      if (val > bestVal) {
        bestVal = val;
        best = c;
      }
    }
    if (!best) break;
    chosen.push(best);
  }

  /* Reasons, most specific first. */
  const reasonsFor = (c: (typeof eligible)[number]): string[] => {
    const out: string[] = [];
    const pos = c.content.hits.filter((h) => h.contrib > 0 && h.e.w > 0).sort((a, b) => b.contrib - a.contrib);
    const fans = (h: (typeof pos)[number]) =>
      [...h.e.films]
        .filter((f) => f.w > 0 && normalizeTitle(f.title) !== normalizeTitle(c.d.title))
        .sort((a, b) => b.rating - a.rating)
        .map((f) => f.title);
    const dir = pos.find((h) => h.ft.kind === "d" && fans(h).length);
    if (dir) out.push(`From ${dir.ft.label}, director of ${list(fans(dir).slice(0, 2))}`);
    const cast = pos.find((h) => h.ft.kind === "c" && fans(h).length >= 2);
    if (cast && out.length < 2) out.push(`With ${cast.ft.label}, who's in ${fans(cast).length} films you rate highly`);
    const v = votes.get(c.d.id);
    if (v && v.from.length && out.length < 2) {
      const best = [...v.from].sort((a, b) => b.rating - a.rating).slice(0, 2);
      out.push(`Because you loved ${list(best.map((f) => `${f.title} (${stars(f.rating)})`))}`);
    }
    const themes = pos.filter((h) => h.ft.kind === "k" && h.e.n >= 2 && !GENERIC_KEYWORDS.has(h.ft.label.toLowerCase())).slice(0, 2);
    if (themes.length && out.length < 2) {
      out.push(`Themes you keep rating highly: ${list(themes.map((h) => h.ft.label.toLowerCase()))}`);
    }
    if (!out.length && req.source === "new") {
      const g = c.d.genres?.find((x) => genreIds.includes(x.id))?.name ?? c.d.genres?.[0]?.name;
      out.push(`One of the best-loved ${g ? g.toLowerCase() + " films" : "films"} you haven't logged`);
    }
    if (c.saved) out.push("It's on your watchlist too");
    const since = req.source === "watchlist" ? sinceLine(c.added) : null;
    if (since) out.push(since);
    return out.slice(0, 3);
  };

  const results = chosen.map((c) =>
    buildCard(c.d, { score: Math.round(c.s * 100), reasons: reasonsFor(c), imdbRating: null, watch: c.watch }),
  );
  if (omdbEnabled()) results[0] = { ...results[0], imdbRating: await getImdbRating(chosen[0].d.imdb_id).catch(() => null) };
  if (sample.length && !rated.length) notes.push("We couldn't match your rated films on TMDB, so this pick isn't tailored.");
  return { pick: results[0], alternates: results.slice(1), notes, considered };
}
