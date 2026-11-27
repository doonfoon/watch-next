// "Like X, but…" steering, powered by Claude. Optional: needs ANTHROPIC_API_KEY.
//
// Two small calls per request:
//   1. interpretModifier: turns "but funnier and set in space" into structured hints
//      (genres to boost/avoid, themes to search, runtime/year limits) that widen the
//      candidate pool and filter it.
//   2. rerank: reads the top candidates' synopses and rates how well each one fits
//      the request, which is something keyword matching can't judge.

import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { GENRES } from "./tmdb";

const MODEL = "claude-opus-5-5";

export function aiEnabled(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

let client: Anthropic | null = null;
function anthropic(): Anthropic {
  client ??= new Anthropic();
  return client;
}

const GENRE_NAMES = GENRES.map((g) => g.name);

const SteeringSchema = z.object({
  boost_genres: z.array(z.string()).describe("Genres from the allowed list the request asks for more of"),
  avoid_genres: z.array(z.string()).describe("Genres from the allowed list the request asks to avoid"),
  themes: z
    .array(z.string())
    .describe("Up to 4 short concrete themes/settings/moods as TMDB-style keywords, e.g. 'space', 'heist', 'time loop'"),
  max_runtime_minutes: z.number().nullable(),
  min_year: z.number().nullable(),
  max_year: z.number().nullable(),
});

export interface Steering {
  boostGenreIds: number[];
  avoidGenreIds: number[];
  themes: string[];
  maxRuntime: number | null;
  minYear: number | null;
  maxYear: number | null;
}

function toGenreIds(names: string[]): number[] {
  const wanted = new Set(names.map((n) => n.toLowerCase()));
  return GENRES.filter((g) => wanted.has(g.name.toLowerCase())).map((g) => g.id);
}

async function parse<T extends z.ZodType>(schema: T, system: string, prompt: string): Promise<z.infer<T> | null> {
  const response = await anthropic().beta.messages.parse({
    model: MODEL,
    max_tokens: 8000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: betaZodOutputFormat(schema) },
    system,
    messages: [{ role: "user", content: prompt }],
  });
  if (response.stop_reason === "refusal") return null;
  return response.parsed_output ?? null;
}

export async function interpretModifier(lovedTitles: string[], modifier: string): Promise<Steering | null> {
  const out = await parse(
    SteeringSchema,
    "You translate a movie-night request into search hints for a recommender built on TMDB data. " +
      `Only use genres from this list: ${GENRE_NAMES.join(", ")}. ` +
      "Leave fields empty or null when the request doesn't mention them. Don't invent constraints.",
    `The user loves: ${lovedTitles.join("; ")}.\nThey want something like those, but: "${modifier}"`,
  );
  if (!out) return null;
  return {
    boostGenreIds: toGenreIds(out.boost_genres),
    avoidGenreIds: toGenreIds(out.avoid_genres),
    themes: out.themes.slice(0, 4),
    maxRuntime: out.max_runtime_minutes,
    minYear: out.min_year,
    maxYear: out.max_year,
  };
}

const RerankSchema = z.object({
  ratings: z.array(
    z.object({
      id: z.number(),
      fit: z.number().describe("0-10: how well this movie matches BOTH the loved movies and the 'but…' request"),
      reason: z.string().describe("Max 15 words, addressed to the user, about why it fits the request"),
    }),
  ),
});

export interface RerankCandidate {
  id: number;
  title: string;
  year: string | null;
  genres: string[];
  keywords: string[];
  overview: string;
}

export async function rerank(
  lovedTitles: string[],
  hatedTitles: string[],
  modifier: string,
  candidates: RerankCandidate[],
): Promise<Map<number, { fit: number; reason: string }>> {
  const list = candidates
    .map(
      (c) =>
        `[${c.id}] ${c.title} (${c.year ?? "?"}) | ${c.genres.join(", ")} | themes: ${c.keywords.slice(0, 8).join(", ")}\n` +
        `    ${c.overview.slice(0, 300)}`,
    )
    .join("\n");
  const out = await parse(
    RerankSchema,
    "You are a film expert rating how well candidate movies fit a viewer's request. " +
      "Judge tone, pacing and themes from the synopsis and themes, not just genre labels. " +
      "Rate every candidate exactly once, using its id.",
    `Loved: ${lovedTitles.join("; ")}\n` +
      (hatedTitles.length ? `Disliked: ${hatedTitles.join("; ")}\n` : "") +
      `Request: something like the loved movies, but "${modifier}"\n\nCandidates:\n${list}`,
  );
  const map = new Map<number, { fit: number; reason: string }>();
  for (const r of out?.ratings ?? []) {
    map.set(r.id, { fit: Math.max(0, Math.min(10, r.fit)), reason: r.reason });
  }
  return map;
}
