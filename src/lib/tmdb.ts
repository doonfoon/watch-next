// Thin server-side client for The Movie Database (TMDB) v3 API.
// Auth: set TMDB_READ_ACCESS_TOKEN (preferred, "API Read Access Token")
// or TMDB_API_KEY (the short v3 key) in .env.local.

const BASE = "https://api.themoviedb.org/3";
export const IMAGE_BASE = "https://image.tmdb.org/t/p";

export class TmdbConfigError extends Error {}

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
  overview?: string;
  vote_average?: number;
  vote_count?: number;
  popularity?: number;
  genre_ids?: number[];
  adult?: boolean;
}

export interface MovieDetails extends MovieSummary {
  genres: Genre[];
  runtime?: number;
  keywords?: { keywords: Keyword[] };
  credits?: { cast: CastMember[]; crew: CrewMember[] };
  recommendations?: { results: MovieSummary[] };
  similar?: { results: MovieSummary[] };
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
  const res = await fetch(`${BASE}${path}${qs ? `?${qs}` : ""}`, {
    headers: { accept: "application/json", ...headers },
    // TMDB data changes slowly; cache responses for a day.
    next: { revalidate: 60 * 60 * 24 },
  });
  if (!res.ok) {
    throw new Error(`TMDB ${path} failed: ${res.status} ${res.statusText}`);
  }
  return (await res.json()) as T;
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
    append_to_response: ["credits", "keywords", ...extra].join(","),
  });
}

export async function getPersonMovies(personId: number, role: "Director" | "Writing"): Promise<MovieSummary[]> {
  const data = await tmdb<{ crew: (MovieSummary & { job: string; department: string })[] }>(
    `/person/${personId}/movie_credits`,
    { language: "en-US" },
  );
  return data.crew.filter((c) => (role === "Director" ? c.job === "Director" : c.department === "Writing"));
}

export async function discoverByKeywords(keywordIds: number[], genreIds: number[]): Promise<MovieSummary[]> {
  if (keywordIds.length === 0) return [];
  const data = await tmdb<Paged<MovieSummary>>("/discover/movie", {
    with_keywords: keywordIds.join("|"), // OR
    with_genres: genreIds.join("|"),
    sort_by: "vote_count.desc",
    include_adult: "false",
    "vote_count.gte": 100,
    page: 1,
  });
  return data.results;
}

export function posterUrl(path: string | null | undefined, size: "w92" | "w185" | "w342" = "w185"): string | null {
  return path ? `${IMAGE_BASE}/${size}${path}` : null;
}
