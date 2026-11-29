// The Swipe hunt "brain": learns taste from swipes and decides what to show next.
//
// Ideas it borrows:
// - Separate taste from "have I seen it": a film you've seen and loved is the strongest taste
//   signal but should never be the pick (want-to-watch and loved are different signals).
// - Cold-start elicitation (MovieLens, Rashid et al. 2002): open with familiar films that
//   cover different styles, so each early answer is quick and informative.
// - Explore → exploit with diversity (bandits + MMR): early cards favour variety, later cards
//   favour what we predict you'll like, without showing near-duplicates back to back.
// - Rocchio-style profile with IDF: loves/wants add weight to a film's tags, nopes subtract;
//   rare, specific tags ("time loop") count more than broad ones ("Drama").

import type { Recommendation } from "./types";

export type Signal = "love" | "want" | "nope" | "skip";
export interface Swipe {
  id: number;
  signal: Signal;
}

/** How much each swipe moves the profile. */
const SIGNAL_WEIGHT: Record<Signal, number> = { love: 1.0, want: 1.2, nope: -0.8, skip: -0.1 };
export const POSITIVE: Signal[] = ["love", "want"];

export const MIN_SWIPES_TO_PICK = 6;
export const MIN_SWIPES_AUTO = 12;
export const MAX_SWIPES = 30;

export type Idf = Map<string, number>;

/** Rarer tags carry more information. Genres get a little less on top (they're coarse). */
export function buildIdf(pool: Recommendation[]): Idf {
  const df = new Map<string, number>();
  for (const r of pool) for (const t of new Set(r.tags ?? [])) df.set(t, (df.get(t) ?? 0) + 1);
  const n = Math.max(1, pool.length);
  const idf: Idf = new Map();
  for (const [t, c] of df) idf.set(t, Math.log(1 + n / c) * (t.startsWith("genre:") ? 0.6 : 1));
  return idf;
}

export type Profile = Map<string, number>;

export function buildProfile(history: Swipe[], byId: Map<number, Recommendation>, idf: Idf): Profile {
  const p: Profile = new Map();
  for (const s of history) {
    const tags = byId.get(s.id)?.tags ?? [];
    if (!tags.length) continue;
    const w = SIGNAL_WEIGHT[s.signal] / Math.sqrt(tags.length);
    for (const t of tags) p.set(t, (p.get(t) ?? 0) + w * (idf.get(t) ?? 1));
  }
  return p;
}

/** Predicted affinity, roughly −1…1 (cosine-like). */
export function predict(r: Recommendation, profile: Profile, idf: Idf): number {
  const tags = r.tags ?? [];
  if (!tags.length || !profile.size) return 0;
  let dot = 0;
  let norm = 0;
  for (const t of tags) {
    const w = idf.get(t) ?? 1;
    dot += (profile.get(t) ?? 0) * w;
    norm += w * w;
  }
  let pnorm = 0;
  for (const v of profile.values()) pnorm += v * v;
  return pnorm && norm ? dot / Math.sqrt(norm * pnorm) : 0;
}

export function similarity(a: Recommendation, b: Recommendation): number {
  const A = new Set(a.tags ?? []);
  const B = b.tags ?? [];
  if (!A.size || !B.length) return 0;
  let inter = 0;
  for (const t of B) if (A.has(t)) inter++;
  return inter / (A.size + B.length - inter);
}

/** 0…1: how familiar a film is likely to be (log of vote count against the pool's max). */
export function familiarity(r: Recommendation, maxVotes: number): number {
  return maxVotes > 1 ? Math.log10((r.votes ?? 0) + 1) / Math.log10(maxVotes + 1) : 0.5;
}

/**
 * Choose the next card.
 * Early (calibration): familiar, well-loved films covering tags we haven't asked about yet.
 * Later: predicted affinity, with a shrinking bonus for novelty and a penalty for repeats.
 */
export function chooseNext(
  pool: Recommendation[],
  opts: { exclude: Set<number>; history: Swipe[]; shown: Recommendation[]; profile: Profile; idf: Idf; freshIds: Set<number> },
): Recommendation | undefined {
  const step = opts.history.length;
  const candidates = pool.filter((r) => !opts.exclude.has(r.id));
  if (!candidates.length) return undefined;
  const maxVotes = Math.max(1, ...pool.map((r) => r.votes ?? 0));
  const seenTags = new Set(opts.shown.flatMap((r) => r.tags ?? []));
  const recent = opts.shown.slice(-4);
  // λ: how much we trust the profile. Grows with swipes.
  const lambda = Math.min(0.85, 0.15 + step * 0.05);
  const calibrating = step < MIN_SWIPES_TO_PICK;

  let best: Recommendation | undefined;
  let bestScore = -Infinity;
  for (const r of candidates) {
    const tags = r.tags ?? [];
    const novelty = tags.length ? tags.filter((t) => !seenTags.has(t)).length / tags.length : 0;
    const repeat = recent.length ? Math.max(...recent.map((x) => similarity(r, x))) : 0;
    const quality = (r.score ?? 50) / 100;
    const fam = familiarity(r, maxVotes);
    const pred = predict(r, opts.profile, opts.idf);
    // Tailored picks get a nudge, but alternate with the deck so the best ones are saved for the reveal.
    const lastWasFresh = opts.shown.length > 0 && opts.freshIds.has(opts.shown[opts.shown.length - 1].id);
    const freshBoost = opts.freshIds.has(r.id) ? (lastWasFresh ? -0.1 : 0.06) : 0;
    const score = calibrating
      ? 0.45 * fam + 0.3 * novelty + 0.25 * quality - 0.5 * repeat
      : lambda * (pred + freshBoost) + (1 - lambda) * (0.6 * novelty + 0.4 * quality) - 0.35 * repeat;
    if (score > bestScore) {
      bestScore = score;
      best = r;
    }
  }
  return best;
}

/** 0…1: how sure we are about your taste. Drives the meter and the auto-finish. */
export function confidence(history: Swipe[]): number {
  const pos = history.filter((s) => POSITIVE.includes(s.signal)).length;
  // Once the profile is good we stop showing things you'd nope, so don't wait for many nopes;
  // skips count as a weak "not this".
  const neg = history.filter((s) => s.signal === "nope").length + 0.5 * history.filter((s) => s.signal === "skip").length;
  return Math.min(1, 0.55 * Math.min(1, pos / 6) + 0.35 * Math.min(1, history.length / 15) + 0.1 * Math.min(1, neg / 2));
}

export function meterLabel(c: number): string {
  if (c < 0.3) return "Sniffing…";
  if (c < 0.6) return "Picking up the scent…";
  if (c < 0.9) return "On the trail…";
  return "Ready to pounce";
}

/**
 * Rank fresh candidates for the final pick.
 * Blends the recommender's own score (who else liked these) with your swipe profile, and
 * steers away from very famous films if you've already seen lots of famous ones.
 */
export function rankPicks(
  candidates: Recommendation[],
  opts: { profile: Profile; idf: Idf; history: Swipe[]; byId: Map<number, Recommendation> },
): Recommendation[] {
  const reacted = opts.history.filter((s) => s.signal !== "skip");
  const seenRate = reacted.length ? opts.history.filter((s) => s.signal === "love").length / reacted.length : 0;
  const maxVotes = Math.max(1, ...candidates.map((r) => r.votes ?? 0), ...[...opts.byId.values()].map((r) => r.votes ?? 0));
  const scored = candidates.map((r) => {
    const pred = predict(r, opts.profile, opts.idf);
    const seenRisk = seenRate * Math.max(0, familiarity(r, maxVotes) - 0.6);
    return { r, s: 0.5 * ((r.score ?? 50) / 100) + 0.5 * ((pred + 1) / 2) - 0.6 * seenRisk };
  });
  return scored.sort((a, b) => b.s - a.s).map((x) => x.r);
}

/** "Because you loved Shaun of the Dead and Hot Fuzz": the positives that share the most with a pick. */
export function becauseOf(pick: Recommendation, history: Swipe[], byId: Map<number, Recommendation>): string | null {
  const positives = history
    .filter((s) => POSITIVE.includes(s.signal))
    .map((s) => ({ r: byId.get(s.id), signal: s.signal }))
    .filter((x): x is { r: Recommendation; signal: Signal } => Boolean(x.r))
    .map((x) => ({ ...x, sim: similarity(pick, x.r) }))
    .filter((x) => x.sim > 0)
    .sort((a, b) => b.sim - a.sim)
    .slice(0, 2);
  if (!positives.length) return null;
  const verb = positives.every((p) => p.signal === "love") ? "loved" : positives.every((p) => p.signal === "want") ? "wanted" : "liked";
  return `Because you ${verb} ${positives.map((p) => p.r.title).join(" and ")}`;
}
