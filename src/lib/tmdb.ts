// Thin server-side client for The Movie Database (TMDB) v3 API.
// Auth: set TMDB_READ_ACCESS_TOKEN (preferred, "API Read Access Token")
// or TMDB_API_KEY (the short v3 key) in .env.local.

const BASE = "https://api.themoviedb.org/3";
export const IMAGE_BASE = "https://image.tmdb.org/t/p";

export class TmdbConfigError extends Error {}
/** TMDB kept answering 429 (too many requests per second). */
export class TmdbBusyError extends Error {}

export interface Genre {
  id: number;
  name: string;
}

export interface Keyword {
  id: number;
  name: string;
}

export interface CastMember {
  id: number;
  name: string;
  character?: string;
  order: number;
  profile_path?: string | null;
  popularity?: number;
}

export interface CrewMember {
  id: number;
  name: string;
  job: string;
  department: string;
}

export interface MovieSummary {
  id: number;
  title: string;
  release_date?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  overview?: string;
  vote_average?: number;
  vote_count?: number;
  popularity?: number;
  genre_ids?: number[];
  original_language?: string;
  original_title?: string;
  adult?: boolean;
}

export interface Provider {
  provider_id: number;
  provider_name: string;
  logo_path: string | null;
  display_priority?: number;
  /** Per-country popularity rank, e.g. { US: 3 }. */
  display_priorities?: Record<string, number>;
}

/** One country's entry from TMDB's watch/providers (data by JustWatch). */
export interface RegionProviders {
  link?: string;
  flatrate?: Provider[];
  free?: Provider[];
  ads?: Provider[];
  rent?: Provider[];
  buy?: Provider[];
}

export interface MovieDetails extends MovieSummary {
  genres: Genre[];
  runtime?: number;
  revenue?: number;
  budget?: number;
  imdb_id?: string | null;
  keywords?: { keywords: Keyword[] };
  credits?: { cast: CastMember[]; crew: CrewMember[] };
  recommendations?: { results: MovieSummary[] };
  similar?: { results: MovieSummary[] };
  "watch/providers"?: { results: Record<string, RegionProviders> };
  videos?: { results: Video[] };
}

export interface Video {
  key: string;
  site: string; // "YouTube", "Vimeo"
  type: string; // "Trailer", "Teaser", "Clip"…
  official?: boolean;
  iso_639_1?: string;
  published_at?: string;
}

/** Best trailer link: official YouTube trailer in English first, then any trailer, then a teaser. */
export function trailerUrl(m: MovieDetails): string | null {
  const vids = (m.videos?.results ?? []).filter((v) => v.site === "YouTube" && v.key);
  const rank = (v: Video) =>
    (v.type === "Trailer" ? 0 : v.type === "Teaser" ? 2 : 4) + (v.official ? 0 : 1) + (v.iso_639_1 === "en" ? 0 : 0.5);
  const best = [...vids].filter((v) => v.type === "Trailer" || v.type === "Teaser").sort((a, b) => rank(a) - rank(b))[0];
  return best ? `https://www.youtube.com/watch?v=${encodeURIComponent(best.key)}` : null;
}

interface Paged<T> {
  page: number;
  results: T[];
  total_pages: number;
}

function authParts(): { headers: Record<string, string>; query: string } {
  const token = process.env.TMDB_READ_ACCESS_TOKEN;
  const key = process.env.TMDB_API_KEY;
  if (token) {
    return { headers: { Authorization: `Bearer ${token}` }, query: "" };
  }
  if (key) {
    return { headers: {}, query: `api_key=${encodeURIComponent(key)}` };
  }
  throw new TmdbConfigError(
    "Missing TMDB credentials. Set TMDB_READ_ACCESS_TOKEN or TMDB_API_KEY in .env.local.",
  );
}

async function tmdb<T>(path: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
  const { headers, query } = authParts();
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") search.set(k, String(v));
  }
  const qs = [search.toString(), query].filter(Boolean).join("&");
  const url = `${BASE}${path}${qs ? `?${qs}` : ""}`;
  // TMDB has no daily quota, only a per-second rate limit (HTTP 429). Wait and retry a couple of times.
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      headers: { accept: "application/json", ...headers },
      // TMDB data changes slowly; cache responses for a day.
      next: { revalidate: 60 * 60 * 24 },
    });
    if (res.status === 429 && attempt < 2) {
      const wait = Math.min(5, Number(res.headers.get("retry-after")) || 1 + attempt);
      console.warn(`[tmdb] Rate limited on ${path}; retrying in ${wait}s`);
      await new Promise((r) => setTimeout(r, wait * 1000));
      continue;
    }
    if (res.status === 429) {
      console.error(`[tmdb] Still rate limited on ${path} after retries`);
      throw new TmdbBusyError("The movie database is busy right now. Please try again in a moment.");
    }
    if (!res.ok) throw new Error(`TMDB ${path} failed: ${res.status} ${res.statusText}`);
    return (await res.json()) as T;
  }
}

export async function searchMovies(query: string): Promise<MovieSummary[]> {
  const data = await tmdb<Paged<MovieSummary>>("/search/movie", {
    query,
    include_adult: "false",
    language: "en-US",
    page: 1,
  });
  return data.results.filter((m) => !m.adult);
}

export function getMovieDetails(id: number, extra: ("recommendations" | "similar")[] = []): Promise<MovieDetails> {
  return tmdb<MovieDetails>(`/movie/${id}`, {
    language: "en-US",
    append_to_response: ["credits", "keywords", "watch/providers", "videos", ...extra].join(","),
  });
}

export async function getPersonMovies(personId: number, role: "Director" | "Writing"): Promise<MovieSummary[]> {
  const data = await tmdb<{ crew: (MovieSummary & { job: string; department: string })[] }>(
    `/person/${personId}/movie_credits`,
    { language: "en-US" },
  );
  return data.crew.filter((c) => (role === "Director" ? c.job === "Director" : c.department === "Writing"));
}

export async function discover(opts: {
  keywordIds?: number[];
  genreIds?: number[];
  /** Require every genre/keyword instead of any of them. */
  genresAll?: boolean;
  keywordsAll?: boolean;
  withoutGenreIds?: number[];
  minYear?: number;
  maxYear?: number;
  maxRuntime?: number;
  minRuntime?: number;
  language?: string;
  maxVotes?: number;
  minVotes?: number;
  /** TMDB sort, e.g. "vote_count.desc" (default), "vote_average.desc", "popularity.desc". */
  sortBy?: string;
  page?: number;
}): Promise<MovieSummary[]> {
  const data = await tmdb<Paged<MovieSummary>>("/discover/movie", {
    with_keywords: opts.keywordIds?.join(opts.keywordsAll ? "," : "|"), // "," = AND, "|" = OR
    with_genres: opts.genreIds?.join(opts.genresAll ? "," : "|"),
    without_genres: opts.withoutGenreIds?.join(","),
    "primary_release_date.gte": opts.minYear ? `${opts.minYear}-01-01` : undefined,
    "primary_release_date.lte": opts.maxYear ? `${opts.maxYear}-12-31` : undefined,
    "with_runtime.lte": opts.maxRuntime,
    "with_runtime.gte": opts.minRuntime,
    with_original_language: opts.language,
    "vote_count.lte": opts.maxVotes,
    sort_by: opts.sortBy ?? "vote_count.desc",
    include_adult: "false",
    "vote_count.gte": opts.minVotes ?? 100,
    page: opts.page ?? 1,
  });
  return data.results;
}

/** Streaming services available in a country, most popular first. */
// Services list the same thing several ways: "Netflix Standard with Ads", "HBO Max Amazon Channel",
// "Peacock Premium Plus"… Strip those suffixes so each service appears once.
const PROVIDER_VARIANT =
  /\s+(standard with ads|basic with ads|with ads|amazon channel|apple tv channel|roku premium channel|kids|premium plus|premium)$/i;

export function providerBaseName(name: string): string {
  let base = name.trim();
  for (let prev = ""; prev !== base; ) {
    prev = base;
    base = base.replace(PROVIDER_VARIANT, "").trim();
  }
  return base || name;
}

/** Streaming services in a country, most popular there first, one entry per service. */
export async function getProviderList(region: string): Promise<Provider[]> {
  const data = await tmdb<{ results: Provider[] }>("/watch/providers/movie", { watch_region: region, language: "en-US" });
  const rank = (p: Provider) => p.display_priorities?.[region] ?? p.display_priority ?? 999;
  const byBase = new Map<string, Provider>();
  for (const p of [...data.results].sort((a, b) => rank(a) - rank(b))) {
    const base = providerBaseName(p.provider_name);
    const existing = byBase.get(base);
    // Keep the most popular entry, but prefer the plain "Netflix" entry's id and logo when there is one.
    if (!existing) byBase.set(base, { ...p, provider_name: base });
    else if (p.provider_name === base) byBase.set(base, { ...p, provider_name: base, display_priority: rank(existing) });
  }
  return [...byBase.values()];
}

/** Resolve a free-text theme ("time travel") to a TMDB keyword id. */
export async function findKeyword(query: string): Promise<Keyword | null> {
  const data = await tmdb<Paged<Keyword>>("/search/keyword", { query, page: 1 });
  const exact = data.results.find((k) => k.name.toLowerCase() === query.toLowerCase());
  return exact ?? data.results[0] ?? null;
}

/** TMDB's fixed movie genre list. */
export const GENRES: Genre[] = [
  { id: 28, name: "Action" },
  { id: 12, name: "Adventure" },
  { id: 16, name: "Animation" },
  { id: 35, name: "Comedy" },
  { id: 80, name: "Crime" },
  { id: 99, name: "Documentary" },
  { id: 18, name: "Drama" },
  { id: 10751, name: "Family" },
  { id: 14, name: "Fantasy" },
  { id: 36, name: "History" },
  { id: 27, name: "Horror" },
  { id: 10402, name: "Music" },
  { id: 9648, name: "Mystery" },
  { id: 10749, name: "Romance" },
  { id: 878, name: "Science Fiction" },
  { id: 10770, name: "TV Movie" },
  { id: 53, name: "Thriller" },
  { id: 10752, name: "War" },
  { id: 37, name: "Western" },
];

export function posterUrl(
  path: string | null | undefined,
  size: "w92" | "w185" | "w342" | "w500" | "w780" = "w185",
): string | null {
  return path ? `${IMAGE_BASE}/${size}${path}` : null;
}
