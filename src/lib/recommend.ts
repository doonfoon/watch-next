import { getImdbRating, IMDB_LIMIT_NOTE, omdbAvailable, omdbEnabled, omdbLimited } from "./omdb";
import { isEmptySteering, mergeSteering, parseModifier, type Steering } from "./modifiers";
import { aiEnabled, interpretModifier, rerank } from "./steer";
import { inTitleSet } from "./titles";
import {
  discover,
  findKeyword,
  getMovieDetails,
  getPersonMovies,
  getProviderList,
  posterUrl,
  providerBaseName,
  searchMovies,
  trailerUrl,
  type Keyword,
  type MovieDetails,
  type MovieSummary,
  type Provider,
} from "./tmdb";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type TraitCategory = "genre" | "keyword" | "director" | "writer" | "cast" | "era" | "language";

/** Something the picked movies have in common, e.g. "heist" or "1990s". */
export interface Trait {
  id: string; // e.g. "keyword:9715", "era:1990", "language:ko"
  category: TraitCategory;
  label: string;
  count: number; // how many picks share it
  total: number; // how many picks there are
  movies: string[]; // which picks share it
}

export interface RecommendRequest {
  /** The 2–5 movies the user is in the mood for. */
  movies: number[];
  /** Trait ids the user switched off. */
  disabledTraits?: string[];
  /** Trait ids every result must have ("must-haves"). */
  requiredTraits?: string[];
  /** Free text for "like these, but…", e.g. "shorter, not like Tenet". Parsed by rules (src/lib/modifiers.ts). */
  modifier?: string;
  minImdb?: number;
  minTmdb?: number;
  /** ISO 3166-1 country for where-to-watch data, e.g. "US". */
  region?: string;
  /** Only keep movies streaming on these TMDB provider ids. */
  services?: number[];
  /** TMDB ids to leave out, e.g. movies the viewer marked "seen it". */
  exclude?: number[];
  /** "title|year" keys (see lib/titles) of films the viewer has watched, e.g. from a Letterboxd export. */
  excludeTitles?: string[];
  /** How many results to return (default 24, max 60). Extra ones refill spots the viewer clears. */
  limit?: number;
  /** Don't look up IMDb ratings for display (the client fetches them for cards it shows). */
  skipImdb?: boolean;
}

export interface WatchProvider {
  id: number;
  name: string;
  logo: string | null;
}

export interface WhereToWatch {
  /** TMDB's watch page for the movie (links out to each service; data by JustWatch). */
  link: string | null;
  stream: WatchProvider[];
  rent: WatchProvider[];
  buy: WatchProvider[];
}

export interface Recommendation {
  id: number;
  title: string;
  year: string | null;
  poster: string | null;
  backdrop: string | null;
  overview: string;
  runtime: number | null;
  genres: string[];
  tmdbRating: number | null;
  /** TMDB vote count: a rough "how well known is it" signal. */
  votes: number;
  imdbRating: number | null;
  imdbUrl: string | null;
  letterboxdUrl: string;
  trailerUrl: string | null;
  /** Genres, themes and director, used by Swipe hunt to learn from keeps and passes. */
  tags: string[];
  score: number; // 0–100
  matched: string[]; // labels of shared traits this movie has
  reasons: string[];
  aiReason: string | null;
  watch: WhereToWatch | null;
}

export interface RecommendResponse {
  traits: Trait[];
  /** One-line description of what the pack shares, e.g. "1990s crime thrillers with themes of heist…". */
  summary: string | null;
  results: Recommendation[];
  notes: string[];
  /** What we applied from the "but…" box, e.g. "Funnier", "Not like Tenet (2020)". */
  understood: string[];
  /** Phrases from the "but…" box we couldn't use. */
  notUnderstood: string[];
}

// ---------------------------------------------------------------------------
// Tuning
// ---------------------------------------------------------------------------

/** Relative importance of each kind of shared trait. */
const CATEGORY_WEIGHT: Record<TraitCategory, number> = {
  genre: 1.5,
  keyword: 1.5, // the "vibe": themes, moods, settings
  director: 1.3,
  writer: 1,
  cast: 0.7,
  era: 0.8,
  language: 1,
};
const MAX_KEYWORD_TRAITS = 8;
const WRITING_JOBS = new Set(["Screenplay", "Writer", "Story", "Novel", "Author", "Characters"]);
const TOP_CAST = 6;
const RESULT_LIMIT = 24;
const MAX_RESULT_LIMIT = 60;
/** Without an IMDb filter, look up ratings only for the cards people see first. */
const DISPLAY_IMDB = 24;
const RERANK_LIMIT = 30;
const MIN_TMDB_VOTES = 50;
/** Minimum common-thread score (0–1) for a result when the picks share something. */
const MIN_THREAD = 0.15;
/** How hard to mark down a movie missing the genres most of the pack shares (0–1). */
const CORE_GENRE_PENALTY = 0.45;

// ---------------------------------------------------------------------------
// Feature extraction
// ---------------------------------------------------------------------------

type Entity = { id: number | string; name: string };
type Features = Record<TraitCategory, Entity[]>;

function year(date?: string): string | null {
  return date ? date.slice(0, 4) : null;
}

function decadeOf(date?: string): number | null {
  const y = Number(year(date));
  return y ? Math.floor(y / 10) * 10 : null;
}

const languageNames = new Intl.DisplayNames(["en"], { type: "language" });
function languageName(code: string): string {
  try {
    return languageNames.of(code) ?? code;
  } catch {
    return code;
  }
}

function featuresOf(m: MovieDetails): Features {
  const crew = m.credits?.crew ?? [];
  const seenWriters = new Set<number>();
  const decade = decadeOf(m.release_date);
  return {
    genre: m.genres ?? [],
    keyword: m.keywords?.keywords ?? [],
    director: crew.filter((c) => c.job === "Director"),
    writer: crew.filter((c) => {
      if (c.department !== "Writing" || !WRITING_JOBS.has(c.job) || seenWriters.has(c.id)) return false;
      seenWriters.add(c.id);
      return true;
    }),
    cast: [...(m.credits?.cast ?? [])].sort((a, b) => a.order - b.order).slice(0, TOP_CAST),
    era: decade ? [{ id: decade, name: `${decade}s` }] : [],
    language: m.original_language ? [{ id: m.original_language, name: languageName(m.original_language) }] : [],
  };
}

// ---------------------------------------------------------------------------
// Shared traits
// ---------------------------------------------------------------------------

/** TMDB keywords that describe how a film was made or sold, not what it's like. */
const META_KEYWORDS = new Set([
  "remake",
  "sequel",
  "prequel",
  "reboot",
  "spin off",
  "duringcreditsstinger",
  "aftercreditsstinger",
  "woman director",
  "independent film",
  "based on novel or book",
  "based on comic",
  "based on short story",
  "based on play or musical",
  "based on video game",
  "based on tv series",
  "based on young adult novel",
  "live action remake",
  "3d",
  "imax",
  // TMDB "how it made the viewer feel" tags that read oddly as themes ("robbery + excited").
  "excited",
  "amused",
  "admiring",
  "approving",
  "appreciative",
  "awestruck",
  "celebratory",
  "cheerful",
  "compassionate",
  "defiant",
  "disgusted",
  "empathetic",
  "enthusiastic",
  "exhilarated",
  "frightened",
  "joyous",
  "sincere",
]);

function findSharedTraits(seeds: MovieDetails[]): Trait[] {
  const n = seeds.length;
  const tally = new Map<string, Trait>();

  for (const seed of seeds) {
    const f = featuresOf(seed);
    for (const category of Object.keys(f) as TraitCategory[]) {
      for (const e of f[category]) {
        const id = `${category}:${e.id}`;
        const t = tally.get(id) ?? { id, category, label: e.name, count: 0, total: n, movies: [] };
        if (!t.movies.includes(seed.title)) {
          t.movies.push(seed.title);
          t.count++;
        }
        tally.set(id, t);
      }
    }
  }

  const shared = [...tally.values()].filter((t) => t.count >= 2 /* at least two of the picks */);
  // English is the default, so "shared English language" says nothing.
  const useful = shared.filter(
    (t) =>
      !(t.category === "language" && t.id === "language:en") &&
      !(t.category === "keyword" && META_KEYWORDS.has(t.label.toLowerCase())),
  );
  const keywords = useful
    .filter((t) => t.category === "keyword")
    .sort((a, b) => b.count - a.count)
    .slice(0, MAX_KEYWORD_TRAITS);
  const order: TraitCategory[] = ["genre", "keyword", "director", "writer", "cast", "era", "language"];
  return [...useful.filter((t) => t.category !== "keyword"), ...keywords].sort(
    (a, b) => order.indexOf(a.category) - order.indexOf(b.category) || b.count - a.count,
  );
}

/** How well a movie matches one trait (0–1). */
function matchTrait(t: Trait, f: Features, releaseDate?: string): number {
  if (t.category === "era") {
    const decade = Number(t.id.split(":")[1]);
    const y = Number(year(releaseDate));
    if (!y) return 0;
    if (y >= decade && y < decade + 10) return 1;
    return Math.abs(y - (y < decade ? decade : decade + 9)) <= 3 ? 0.5 : 0;
  }
  const key = t.id.slice(t.category.length + 1);
  return f[t.category].some((e) => String(e.id) === key) ? 1 : 0;
}

/**
 * The "common thread" score: how much of what the picks share this movie also has.
 * Each category contributes its weight once, split across its traits by how many picks share them.
 */
function threadScore(traits: Trait[], f: Features, releaseDate?: string): { score: number; matched: Trait[] } {
  const byCategory = new Map<TraitCategory, Trait[]>();
  for (const t of traits) byCategory.set(t.category, [...(byCategory.get(t.category) ?? []), t]);

  let total = 0;
  let weight = 0;
  const matched: Trait[] = [];
  for (const [category, ts] of byCategory) {
    let hit = 0;
    let max = 0;
    for (const t of ts) {
      const m = matchTrait(t, f, releaseDate);
      if (m === 1) matched.push(t); // near-misses (e.g. 2001 for "1990s") count a little but aren't labelled
      hit += m * t.count;
      max += t.count;
    }
    // Nobody hits all 8 shared keywords; a few strong ones should count fully.
    const ratio = category === "keyword" ? Math.min(1, (hit / max) * 2.5) : hit / max;
    total += CATEGORY_WEIGHT[category] * ratio;
    weight += CATEGORY_WEIGHT[category];
  }
  return { score: weight ? total / weight : 0, matched };
}

/** How much a movie resembles one specific pick (0–1), ignoring the shared traits. */
function seedSimilarity(cand: Features, seed: Features): number {
  const ids = (es: Entity[]) => new Set(es.map((e) => String(e.id)));
  const overlap = (a: Entity[], b: Entity[]) => {
    const bs = ids(b);
    return a.filter((e) => bs.has(String(e.id))).length;
  };
  const genre = cand.genre.length ? overlap(cand.genre, seed.genre) / cand.genre.length : 0;
  const kw = Math.min(1, overlap(cand.keyword, seed.keyword) / 3);
  const people =
    overlap(cand.director, seed.director) + overlap(cand.writer, seed.writer) + overlap(cand.cast, seed.cast) > 0
      ? 1
      : 0;
  return 0.3 * genre + 0.5 * kw + 0.2 * people;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx]);
    }
  });
  await Promise.all(workers);
  return out;
}

function list(names: string[], max = 3): string {
  const shown = names.slice(0, max);
  return shown.join(", ") + (names.length > max ? ` +${names.length - max} more` : "");
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const traitKey = (t: Trait) => Number(t.id.split(":")[1]);

// ---------------------------------------------------------------------------
// Pipeline
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Pack summary
// ---------------------------------------------------------------------------

/** [adjective form, plural noun form] for each TMDB genre. */
const GENRE_WORDS: Record<string, [string, string]> = {
  Action: ["action", "action movies"],
  Adventure: ["adventure", "adventures"],
  Animation: ["animated", "animated films"],
  Comedy: ["comedic", "comedies"],
  Crime: ["crime", "crime stories"],
  Documentary: ["documentary", "documentaries"],
  Drama: ["dramatic", "dramas"],
  Family: ["family", "family films"],
  Fantasy: ["fantasy", "fantasies"],
  History: ["historical", "history films"],
  Horror: ["horror", "horror films"],
  Music: ["musical", "music films"],
  Mystery: ["mystery", "mysteries"],
  Romance: ["romantic", "romances"],
  "Science Fiction": ["sci-fi", "sci-fi films"],
  Thriller: ["thriller", "thrillers"],
  War: ["war", "war films"],
  Western: ["western", "westerns"],
};
/** Which genre reads best as the noun ("crime thrillers", not "thriller crime stories"). */
const NOUN_PREFERENCE = [
  "Thriller", "Drama", "Comedy", "Horror", "Mystery", "Western", "Romance", "Documentary", "Fantasy",
  "Adventure", "Science Fiction", "Crime", "Action", "Animation", "Family", "History", "War", "Music",
];

function joinList(xs: string[]): string {
  return xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

/** Turn the active shared traits into one readable sentence. */
export function describeThread(active: Trait[]): string | null {
  if (!active.length) return null;
  const of = (c: TraitCategory) => active.filter((t) => t.category === c).sort((a, b) => b.count - a.count);

  const genres = of("genre")
    .map((t) => t.label)
    .filter((g) => GENRE_WORDS[g])
    .slice(0, 3);
  let phrase = "movies";
  if (genres.length) {
    const noun = [...genres].sort((a, b) => NOUN_PREFERENCE.indexOf(a) - NOUN_PREFERENCE.indexOf(b))[0];
    phrase = [...genres.filter((g) => g !== noun).map((g) => GENRE_WORDS[g][0]), GENRE_WORDS[noun][1]].join(" ");
  }
  const lang = of("language")[0];
  if (lang) phrase = `${lang.label}-language ${phrase}`;
  const era = of("era")[0];
  if (era) phrase = `${era.label} ${phrase}`;

  const parts = [phrase];
  const themes = of("keyword").slice(0, 3).map((t) => t.label.toLowerCase());
  if (themes.length) parts.push(`with themes of ${joinList(themes)}`);

  const maker = of("director")[0] ?? of("writer")[0];
  const star = of("cast")[0];
  let tail = "";
  if (maker) tail = `, plus a ${maker.label} streak`;
  else if (star) tail = `, starring ${star.label}`;

  const sentence = parts.join(" ") + tail;
  return sentence.charAt(0).toUpperCase() + sentence.slice(1) + ".";
}

/**
 * What a card says about why it matched.
 * - unique: genres/themes it shares with one particular pick that the pack as a whole doesn't,
 *   e.g. "Kidnapping + absurd, like Fargo · whodunit, like Knives Out". This is what cards show.
 * - shared: the pack-wide traits it has, e.g. "Crime + comedy + neo-noir". The pack summary already
 *   says this, so it's only listed in the details panel.
 */
function traitReason(
  matched: Trait[],
  allTraits: Trait[],
  f: Features,
  seedFeatures: Features[],
  seedTitles: string[],
): { unique: string | null; shared: string | null } {
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

  const order: TraitCategory[] = ["genre", "keyword", "era", "language"];
  const sharedTraits = matched
    .filter((t) => order.includes(t.category))
    .sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category) || b.count - a.count)
    .slice(0, 4);
  const shared = sharedTraits.length
    ? `Shares ${sharedTraits.map((t) => (t.category === "genre" ? t.label.toLowerCase() : t.label)).join(" + ")} with your pack`
    : null;

  // Anything the pack shares (on, ignored or must-have) is already in the summary, so skip it here.
  const packWide = new Set(allTraits.map((t) => t.id));
  const candGenres = f.genre.filter((g) => !packWide.has(`genre:${g.id}`));
  const candKeywords = f.keyword.filter(
    (k) => !packWide.has(`keyword:${k.id}`) && !META_KEYWORDS.has(k.name.toLowerCase()),
  );

  const perSeed = seedFeatures.map((sf, i) => {
    const g = new Set(sf.genre.map((x) => String(x.id)));
    const k = new Set(sf.keyword.map((x) => String(x.id)));
    const labels = [
      ...candKeywords.filter((x) => k.has(String(x.id))).map((x) => x.name.toLowerCase()),
      ...candGenres.filter((x) => g.has(String(x.id))).map((x) => x.name.toLowerCase()),
    ];
    return { title: seedTitles[i], labels };
  });

  const clauses: string[] = [];
  const used = new Set<string>();
  for (const s of [...perSeed].sort((a, b) => b.labels.length - a.labels.length)) {
    const fresh = s.labels.filter((l) => !used.has(l)).slice(0, 2);
    if (!fresh.length) continue;
    fresh.forEach((l) => used.add(l));
    clauses.push(`${fresh.join(" + ")}, like ${s.title}`);
    if (clauses.length === 2) break;
  }
  return { unique: clauses.length ? cap(clauses.join(" · ")) : null, shared };
}

// ---------------------------------------------------------------------------
// Where to watch
// ---------------------------------------------------------------------------

/** Canonical service per base name ("Netflix"), from the country's provider list. */
export type ProviderCanon = Map<string, Provider>;

function whereToWatch(d: MovieDetails, region: string | undefined, canon: ProviderCanon): WhereToWatch | null {
  const r = region ? d["watch/providers"]?.results?.[region] : undefined;
  if (!r) return null;
  const map = (ps: Provider[] | undefined) => {
    const seen = new Set<string>();
    const out: WatchProvider[] = [];
    for (const p of [...(ps ?? [])].sort((a, b) => (a.display_priority ?? 999) - (b.display_priority ?? 999))) {
      const base = providerBaseName(p.provider_name);
      if (seen.has(base)) continue;
      seen.add(base);
      // Use the canonical id so it matches the services the viewer picked.
      const c = canon.get(base);
      out.push({ id: c?.provider_id ?? p.provider_id, name: base, logo: posterUrl(c?.logo_path ?? p.logo_path, "w92") });
    }
    return out;
  };
  return {
    link: r.link ?? null,
    stream: map([...(r.flatrate ?? []), ...(r.free ?? []), ...(r.ads ?? [])]),
    rent: map(r.rent),
    buy: map(r.buy),
  };
}

/** One result card, in the shape the UI expects. Shared by the pack hunt and the Swipe hunt deck. */
export function buildCard(
  d: MovieDetails,
  x: {
    score: number;
    reasons: string[];
    matched?: string[];
    aiReason?: string | null;
    imdbRating: number | null;
    watch: WhereToWatch | null;
  },
): Recommendation {
  return {
    id: d.id,
    title: d.title,
    year: year(d.release_date),
    poster: posterUrl(d.poster_path, "w342"),
    backdrop: posterUrl(d.backdrop_path, "w780"),
    overview: d.overview ?? "",
    runtime: d.runtime || null,
    genres: d.genres.map((g) => g.name),
    tmdbRating: d.vote_count ? Math.round((d.vote_average ?? 0) * 10) / 10 : null,
    votes: d.vote_count ?? 0,
    imdbRating: x.imdbRating,
    imdbUrl: d.imdb_id ? `https://www.imdb.com/title/${d.imdb_id}/` : null,
    letterboxdUrl: `https://letterboxd.com/tmdb/${d.id}/`,
    trailerUrl: trailerUrl(d),
    tags: [
      ...d.genres.map((g) => `genre:${g.name}`),
      ...(d.keywords?.keywords ?? [])
        .filter((k) => !META_KEYWORDS.has(k.name.toLowerCase()))
        .slice(0, 12)
        .map((k) => `theme:${k.name}`),
      ...(d.credits?.crew ?? []).filter((c) => c.job === "Director").map((c) => `director:${c.name}`),
    ],
    score: Math.round(Math.max(0, Math.min(100, x.score))),
    matched: x.matched ?? [],
    reasons: x.reasons,
    aiReason: x.aiReason ?? null,
    watch: x.watch,
  };
}

/** The country's provider list, keyed by base service name ("Netflix"). */
export async function providerCanon(region: string | undefined): Promise<ProviderCanon> {
  if (!region) return new Map();
  const list = await getProviderList(region).catch(() => [] as Provider[]);
  return new Map(list.map((p) => [providerBaseName(p.provider_name), p]));
}

export { whereToWatch, META_KEYWORDS };

/** Look up a "not like …" title on TMDB. */
async function resolveTitle(title: string): Promise<MovieDetails | null> {
  try {
    const [hit] = await searchMovies(title);
    return hit ? await getMovieDetails(hit.id, ["recommendations"]) : null;
  } catch {
    return null;
  }
}

/** A theme phrase only counts if TMDB's keyword is actually about it ("boat" → "boat", not "boating accident"). */
function keywordFits(phrase: string, keyword: Keyword | null): keyword is Keyword {
  if (!keyword) return false;
  const singular = (x: string) => x.toLowerCase().replace(/(?<=\w{3})s$/, "");
  const a = singular(phrase);
  const b = singular(keyword.name);
  return a === b || b.includes(a) || a.includes(b);
}

const NON_ENGLISH_SAMPLE = ["ko", "ja", "fr", "es"];

export async function recommend(req: RecommendRequest): Promise<RecommendResponse> {
  const notes: string[] = [];
  const modifier = req.modifier?.trim() || "";
  const parsed = parseModifier(modifier);
  const understood = parsed.understood.filter((u) => !u.startsWith("Not like "));
  const notUnderstood: string[] = [];

  const [canonList, seeds, notLikeRaw, themeLookups] = await Promise.all([
    req.region ? getProviderList(req.region).catch(() => [] as Provider[]) : Promise.resolve([] as Provider[]),
    Promise.all(req.movies.map((id) => getMovieDetails(id, ["recommendations", "similar"]))),
    Promise.all(parsed.notLike.map(resolveTitle)),
    Promise.all(
      [...parsed.steering.themes.map((t) => ({ t, fromRule: true })), ...parsed.themePhrases.map((t) => ({ t, fromRule: false }))].map(
        async ({ t, fromRule }) => ({ phrase: t, fromRule, keyword: await findKeyword(t).catch(() => null) }),
      ),
    ),
  ]);
  const canon: ProviderCanon = new Map(canonList.map((p) => [providerBaseName(p.provider_name), p]));
  const n = seeds.length;
  const seedTitles = seeds.map((m) => m.title);
  const seedFeatures = seeds.map(featuresOf);

  // "Not like X": resolved titles count as understood.
  const notLike = notLikeRaw.filter((m): m is MovieDetails => m !== null && !req.movies.includes(m.id));
  parsed.notLike.forEach((t, i) => {
    const m = notLikeRaw[i];
    if (m) understood.push(`Not like ${m.title}${m.release_date ? ` (${year(m.release_date)})` : ""}`);
    else notUnderstood.push(`not like ${t}`);
  });

  // Themes: rule themes ("space") always count; free-text ones only if TMDB has a matching keyword.
  const themeKeywords: Keyword[] = [];
  for (const { phrase, fromRule, keyword } of themeLookups) {
    if (keyword && (fromRule || keywordFits(phrase, keyword))) {
      themeKeywords.push(keyword);
      if (!fromRule) understood.push(`About: ${keyword.name}`);
    } else if (!fromRule) {
      notUnderstood.push(phrase);
    }
  }

  let steering: Steering = parsed.steering;

  // Optional: if a Claude key is configured, let it handle what the rules couldn't.
  let aiUsed = false;
  if (notUnderstood.length && aiEnabled()) {
    try {
      const ai = await interpretModifier(seedTitles, modifier);
      if (ai) {
        steering = mergeSteering(steering, ai);
        const extra = await Promise.all(ai.themes.map((t) => findKeyword(t).catch(() => null)));
        themeKeywords.push(...extra.filter((k): k is Keyword => k !== null));
        understood.push(...notUnderstood.map((p) => `“${p}” (via AI)`));
        notUnderstood.length = 0;
        aiUsed = true;
      }
    } catch (err) {
      console.error("interpretModifier failed", err);
    }
  }
  const steered = !isEmptySteering(steering) || themeKeywords.length > 0;

  // ---- 1. What do the picks have in common? ------------------------------
  const traits = findSharedTraits(seeds);
  const disabled = new Set(req.disabledTraits ?? []);
  const active = traits.filter((t) => !disabled.has(t.id));
  if (traits.length === 0) {
    notes.push("These movies don’t have much in common, so results match any of them.");
  }
  const activeOf = (c: TraitCategory) => active.filter((t) => t.category === c);
  const requiredIds = new Set(req.requiredTraits ?? []);
  const required = active.filter((t) => requiredIds.has(t.id));
  // Genres most of the pack shares ("Comedy in 2 of 3") define the vibe. A "but…" request can override them.
  const coreGenres = activeOf("genre").filter(
    (t) => t.count >= Math.max(2, Math.ceil(n / 2)) && !steering.avoidGenreIds.includes(traitKey(t)),
  );

  // ---- 2. Gather candidates ---------------------------------------------
  type Candidate = { summary: MovieSummary; recHits: Set<string>; sourceHits: number };
  const exclude = new Set([...req.movies, ...notLike.map((m) => m.id), ...(req.exclude ?? [])]);
  const candidates = new Map<number, Candidate>();
  const watched = new Set(req.excludeTitles ?? []);
  const hiddenWatched = new Set<number>();
  const add = (m: MovieSummary, recFrom?: string) => {
    if (exclude.has(m.id) || m.adult) return;
    if (watched.size) {
      const y = year(m.release_date);
      if (inTitleSet(watched, m.title, y) || (m.original_title && inTitleSet(watched, m.original_title, y))) {
        hiddenWatched.add(m.id);
        return;
      }
    }
    const c = candidates.get(m.id) ?? { summary: m, recHits: new Set(), sourceHits: 0 };
    if (recFrom) c.recHits.add(recFrom);
    c.sourceHits++;
    candidates.set(m.id, c);
  };

  for (const s of seeds) {
    for (const m of s.recommendations?.results ?? []) add(m, s.title);
    for (const m of s.similar?.results ?? []) add(m);
  }

  const era = activeOf("era")[0];
  const eraLimits = era ? { minYear: traitKey(era) - 3, maxYear: traitKey(era) + 12 } : {};
  const sharedGenres = activeOf("genre").map(traitKey);
  const sharedKeywords = activeOf("keyword").map(traitKey);
  const safe = (p: Promise<MovieSummary[]>) => p.catch(() => [] as MovieSummary[]);
  const none = Promise.resolve([] as MovieSummary[]);

  // Discover searches that respect the "but…" limits.
  const limits = {
    withoutGenreIds: steering.avoidGenreIds,
    minYear: steering.minYear ?? undefined,
    maxYear: steering.maxYear ?? undefined,
    maxRuntime: steering.maxRuntime ?? undefined,
    minRuntime: steering.minRuntime ?? undefined,
    language: steering.onlyLanguage ?? undefined,
    maxVotes: steering.preferObscure ? 3000 : undefined,
  };
  const steerGenres = steering.boostGenreIds.length ? steering.boostGenreIds : sharedGenres;
  const themeIds = themeKeywords.map((k) => k.id);

  const groups = await Promise.all([
    ...activeOf("director").map((t) => safe(getPersonMovies(traitKey(t), "Director"))),
    ...activeOf("writer").map((t) => safe(getPersonMovies(traitKey(t), "Writing"))),
    sharedKeywords.length ? safe(discover({ keywordIds: sharedKeywords, genreIds: sharedGenres, ...eraLimits })) : none,
    sharedGenres.length && era ? safe(discover({ genreIds: sharedGenres, ...eraLimits })) : none,
    // Movies with all of the core genres, so "crime comedies" finds comedies.
    coreGenres.length > 1 || (coreGenres.length && sharedKeywords.length)
      ? safe(discover({ genreIds: coreGenres.map(traitKey), genresAll: true, keywordIds: sharedKeywords, ...eraLimits }))
      : none,
    coreGenres.length > 1 ? safe(discover({ genreIds: coreGenres.map(traitKey), genresAll: true, ...eraLimits })) : none,
    // Must-haves: everything required, together.
    required.some((t) => t.category === "genre" || t.category === "keyword")
      ? safe(
          discover({
            genreIds: required.filter((t) => t.category === "genre").map(traitKey),
            genresAll: true,
            keywordIds: required.filter((t) => t.category === "keyword").map(traitKey),
            keywordsAll: true,
            ...eraLimits,
          }),
        )
      : none,
    ...required.filter((t) => t.category === "director").map((t) => safe(getPersonMovies(traitKey(t), "Director"))),
    ...(steered
      ? [
          themeIds.length ? safe(discover({ ...limits, keywordIds: themeIds, genreIds: steerGenres })) : none,
          sharedKeywords.length ? safe(discover({ ...limits, keywordIds: sharedKeywords, genreIds: steerGenres })) : none,
          steerGenres.length ? safe(discover({ ...limits, genreIds: steerGenres })) : none,
          ...(steering.excludeLanguage === "en"
            ? NON_ENGLISH_SAMPLE.map((language) => safe(discover({ ...limits, genreIds: steerGenres, language })))
            : []),
        ]
      : []),
  ]);
  for (const group of groups) for (const m of group) add(m);

  // ---- 3. Hard filters + cheap pre-rank ---------------------------------
  const inYearRange = (date?: string) => {
    const y = Number(year(date));
    return (!steering.minYear || y >= steering.minYear) && (!steering.maxYear || y <= steering.maxYear);
  };
  const languageOk = (lang?: string) =>
    (!steering.onlyLanguage || lang === steering.onlyLanguage) &&
    (!steering.excludeLanguage || (lang !== undefined && lang !== steering.excludeLanguage));
  const avoid = new Set(steering.avoidGenreIds);
  const boost = new Set(steering.boostGenreIds);
  const themeSet = new Set(themeIds);
  const sharedGenreSet = new Set(sharedGenres);
  // Filters throw candidates away, so look at more of them.
  const detailLimit = req.services?.length || required.length ? 80 : steered || req.minImdb || req.minTmdb ? 60 : 45;

  const pre = [...candidates.values()]
    .filter((c) => (c.summary.vote_count ?? 0) >= 30 && c.summary.release_date)
    .filter((c) => !(c.summary.genre_ids ?? []).some((g) => avoid.has(g)))
    .filter((c) => inYearRange(c.summary.release_date) && languageOk(c.summary.original_language))
    .filter((c) => !req.minTmdb || (c.summary.vote_average ?? 0) >= req.minTmdb - 0.3)
    .map((c) => {
      const g = c.summary.genre_ids ?? [];
      const votes = c.summary.vote_count ?? 0;
      const genreHit = sharedGenreSet.size ? g.filter((id) => sharedGenreSet.has(id)).length / sharedGenreSet.size : 0;
      const coreHit = coreGenres.length && coreGenres.every((t) => g.includes(traitKey(t))) ? 2 : 0;
      const steerHit = boost.size ? g.filter((id) => boost.has(id)).length / boost.size : 0;
      const obscure = steering.preferObscure && votes < 3000 ? 1.5 : 0;
      // Being recommended from several picks is the strongest "fits the group" signal.
      return {
        c,
        pre:
          c.recHits.size * 2.5 +
          c.sourceHits * 0.5 +
          genreHit * 2 +
          coreHit +
          steerHit * 3 +
          obscure +
          Math.log10(votes + 1) / 4,
      };
    })
    .sort((a, b) => b.pre - a.pre)
    .slice(0, detailLimit);

  const details = await mapLimit(pre, 8, ({ c }) => getMovieDetails(c.summary.id).catch(() => null));

  // "Not like X": what X has that none of the picks do.
  const seedIds = (cat: TraitCategory) => new Set(seedFeatures.flatMap((f) => f[cat].map((e) => String(e.id))));
  const seedUnion = Object.fromEntries(
    (["genre", "keyword", "director", "writer", "cast"] as const).map((c) => [c, seedIds(c)]),
  ) as Record<"genre" | "keyword" | "director" | "writer" | "cast", Set<string>>;
  const avoidProfiles = notLike.map((x) => {
    const f = featuresOf(x);
    const distinct = (cat: keyof typeof seedUnion) =>
      new Set(f[cat].map((e) => String(e.id)).filter((id) => !seedUnion[cat].has(id)));
    return {
      genre: distinct("genre"),
      keyword: distinct("keyword"),
      people: new Set([...distinct("director"), ...distinct("writer"), ...distinct("cast")]),
      recs: new Set((x.recommendations?.results ?? []).map((m) => m.id)),
    };
  });
  const notLikePenalty = (f: Features, id: number) =>
    Math.max(
      0,
      ...avoidProfiles.map((p) => {
        const has = (set: Set<string>, es: Entity[]) => es.filter((e) => set.has(String(e.id))).length;
        const genreFrac = f.genre.length ? has(p.genre, f.genre) / f.genre.length : 0;
        const kw = Math.min(1, has(p.keyword, f.keyword) / 3);
        const people = has(p.people, [...f.director, ...f.writer, ...f.cast]) > 0 ? 1 : 0;
        return clamp01(0.25 * genreFrac + 0.4 * kw + 0.35 * people + (p.recs.has(id) ? 0.3 : 0));
      }),
    );

  // ---- 4. Score ----------------------------------------------------------
  interface Scored {
    details: MovieDetails;
    score: number;
    matched: Trait[];
    reasons: string[];
  }
  let filteredByRating = 0;
  let filteredByServices = 0;
  let filteredByRequired = 0;
  const services = new Set(req.region ? (req.services ?? []) : []);
  let scored: Scored[] = [];
  details.forEach((d, i) => {
    if (!d) return;
    if (steering.maxRuntime && d.runtime && d.runtime > steering.maxRuntime) return;
    if (steering.minRuntime && d.runtime && d.runtime < steering.minRuntime) return;
    if (req.minTmdb && ((d.vote_count ?? 0) < MIN_TMDB_VOTES || (d.vote_average ?? 0) < req.minTmdb)) {
      filteredByRating++;
      return;
    }
    if (services.size) {
      const streams = whereToWatch(d, req.region, canon)?.stream ?? [];
      if (!streams.some((p) => services.has(p.id))) {
        filteredByServices++;
        return;
      }
    }

    const f = featuresOf(d);
    if (required.some((t) => matchTrait(t, f, d.release_date) < 1)) {
      filteredByRequired++;
      return;
    }
    const recHits = pre[i].c.recHits;
    const thread = threadScore(active, f, d.release_date);
    // Must share some of the common thread, not just be recommended from one pick.
    // A "but…" request is allowed to pull further from it.
    if (active.length && thread.score < (steered ? MIN_THREAD / 2 : MIN_THREAD)) return;

    // Breadth: resembles all the picks, not just one of them.
    const sims = seedFeatures.map((sf) => seedSimilarity(f, sf));
    const breadth = sims.reduce((a, s) => a + Math.min(1, s / 0.4), 0) / n;

    const votes = d.vote_count ?? 0;
    const quality = clamp01(((d.vote_average ?? 0) - 5) / 3.5) * Math.min(1, Math.log10(votes + 1) / 3.5);
    const buzz = 0.6 * (recHits.size / n) + 0.4 * quality;

    // Fit to the "but…" request.
    const steerParts: number[] = [];
    if (boost.size) steerParts.push(f.genre.filter((g) => boost.has(Number(g.id))).length / boost.size);
    const themeHit = f.keyword.find((k) => themeSet.has(Number(k.id)));
    if (themeSet.size) steerParts.push(themeHit ? 1 : 0);
    if (steering.preferObscure) steerParts.push(votes < 1500 ? 1 : votes < 5000 ? 0.6 : votes < 15000 ? 0.25 : 0);
    const steer = steerParts.length ? steerParts.reduce((a, b) => a + b, 0) / steerParts.length : 0;

    const parts = active.length
      ? [
          [0.55, thread.score],
          [0.2, breadth],
          [0.25, buzz],
        ]
      : [
          [0.65, breadth],
          [0.35, buzz],
        ];
    if (steerParts.length) parts.push([0.4, steer]);
    const totalW = parts.reduce((a, [w]) => a + w, 0);
    const penalty = avoidProfiles.length ? notLikePenalty(f, d.id) : 0;
    // Missing a genre most of the pack shares (e.g. not a comedy when 2 of 3 picks are) costs a lot.
    const genreIds = new Set(f.genre.map((g) => Number(g.id)));
    const coreTotal = coreGenres.reduce((a, t) => a + t.count, 0);
    const coreMissing = coreGenres.filter((t) => !genreIds.has(traitKey(t))).reduce((a, t) => a + t.count, 0);
    const corePenalty = coreTotal ? CORE_GENRE_PENALTY * (coreMissing / coreTotal) : 0;
    const score =
      (parts.reduce((a, [w, v]) => a + w * v, 0) / totalW) * (1 - 0.6 * penalty) * (1 - corePenalty) * 100;

    // Explanations. Cards show the first line, so lead with what's unique to this movie;
    // the pack-wide traits are already in the summary above the results.
    const reasons: string[] = [];
    const why = traitReason(thread.matched, traits, f, seedFeatures, seedTitles);
    if (why.unique) reasons.push(why.unique);
    if (themeHit) reasons.push(`About ${themeHit.name}`);
    for (const t of thread.matched.filter((t) => ["director", "writer"].includes(t.category)).slice(0, 2)) {
      reasons.push(`${t.category === "director" ? "Directed" : "Written"} by ${t.label}, like ${list(t.movies, 2)}`);
    }
    const castHit = thread.matched.find((t) => t.category === "cast");
    if (castHit) reasons.push(`Stars ${castHit.label}, like ${list(castHit.movies, 2)}`);
    if (recHits.size >= 2) reasons.push(`Fans of ${list([...recHits], 3)} also liked this`);
    else if (recHits.size === 1) reasons.push(`Fans of ${[...recHits][0]} also liked this`);
    if (!active.length) {
      const closest = sims.indexOf(Math.max(...sims));
      if (sims[closest] > 0) reasons.push(`Closest to ${seedTitles[closest]}`);
    }
    if (why.shared) reasons.push(why.shared);

    scored.push({ details: d, score, matched: thread.matched, reasons });
  });
  scored.sort((a, b) => b.score - a.score);

  // ---- 5. Optional AI rerank (only when Claude handled part of the request) ---
  const aiReasons = new Map<number, string>();
  const finalScore = new Map(scored.map((s) => [s.details.id, s.score]));
  if (aiUsed) {
    try {
      const fits = await rerank(
        seedTitles,
        modifier,
        scored.slice(0, RERANK_LIMIT).map((s) => ({
          id: s.details.id,
          title: s.details.title,
          year: year(s.details.release_date),
          genres: s.details.genres.map((g) => g.name),
          keywords: (s.details.keywords?.keywords ?? []).map((k) => k.name),
          overview: s.details.overview ?? "",
        })),
      );
      if (fits.size) {
        for (const s of scored) {
          const fit = fits.get(s.details.id);
          if (fit) aiReasons.set(s.details.id, fit.reason);
          // Blend: common thread 40%, request fit 60%. Unrated movies sink.
          finalScore.set(s.details.id, 0.4 * s.score + (fit ? 6 * fit.fit : 0));
        }
        scored = [...scored].sort((a, b) => finalScore.get(b.details.id)! - finalScore.get(a.details.id)!);
      }
    } catch (err) {
      console.error("rerank failed", err);
    }
  }

  // Drop matches we can't explain.
  scored = scored.filter((s) => s.matched.length || s.reasons.length || aiReasons.has(s.details.id));

  // ---- 6. IMDb ratings (filter + display) -------------------------------
  // OMDb's free key allows 1,000 lookups a day, so only look up what's needed: everything we
  // filter when a Min IMDb is set, otherwise just the cards people will see first.
  const filterImdb = Boolean(req.minImdb) && omdbEnabled();
  if (req.minImdb && !omdbEnabled()) notes.push("The IMDb filter needs OMDB_API_KEY on the server, so it was ignored.");
  const imdb = new Map<number, number | null>();
  const kept: Scored[] = [];
  const BATCH = 8;
  const limit = Math.min(MAX_RESULT_LIMIT, Math.max(1, req.limit ?? RESULT_LIMIT));
  for (let i = 0; i < scored.length && kept.length < limit; i += BATCH) {
    const batch = scored.slice(i, i + BATCH);
    if (filterImdb && omdbAvailable()) {
      const ratings = await Promise.all(batch.map((s) => getImdbRating(s.details.imdb_id)));
      batch.forEach((s, j) => imdb.set(s.details.id, ratings[j]));
    }
    for (const s of batch) {
      if (kept.length >= limit) break;
      // If OMDb hit its daily limit mid-way, stop filtering rather than hide everything.
      if (filterImdb && omdbAvailable()) {
        const r = imdb.get(s.details.id);
        if (r === null || r === undefined || r < req.minImdb!) {
          filteredByRating++;
          continue;
        }
      }
      kept.push(s);
    }
  }
  if (filterImdb && omdbLimited()) notes.push(IMDB_LIMIT_NOTE);
  if (!filterImdb && !req.skipImdb && omdbAvailable()) {
    const shown = kept.slice(0, DISPLAY_IMDB);
    const ratings = await Promise.all(shown.map((s) => getImdbRating(s.details.imdb_id)));
    shown.forEach((s, j) => imdb.set(s.details.id, ratings[j]));
  }
  if (hiddenWatched.size) {
    notes.push(
      `Hid ${hiddenWatched.size} movie${hiddenWatched.size === 1 ? "" : "s"} you've already watched on Letterboxd.`,
    );
  }
  if (filteredByRequired) {
    notes.push(
      `${filteredByRequired} match${filteredByRequired === 1 ? " was" : "es were"} missing a must-have, so ${
        filteredByRequired === 1 ? "it was" : "they were"
      } hidden.`,
    );
  }
  if (filteredByServices) {
    notes.push(
      `${filteredByServices} match${filteredByServices === 1 ? " isn’t" : "es aren’t"} streaming on your services, so ${
        filteredByServices === 1 ? "it was" : "they were"
      } hidden.`,
    );
  }
  if (filteredByRating) {
    notes.push(`${filteredByRating} match${filteredByRating === 1 ? " was" : "es were"} hidden by your rating filters.`);
  }

  const results: Recommendation[] = kept.map((s) =>
    buildCard(s.details, {
      score: finalScore.get(s.details.id) ?? s.score,
      matched: s.matched.filter((t) => !["director", "writer", "cast"].includes(t.category)).map((t) => t.label),
      reasons: s.reasons,
      aiReason: aiReasons.get(s.details.id) ?? null,
      imdbRating: imdb.get(s.details.id) ?? null,
      watch: whereToWatch(s.details, req.region, canon),
    }),
  );

  return { traits, summary: describeThread(active), results, notes, understood, notUnderstood };
}
