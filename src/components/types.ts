// Client-side shapes. Server types are imported type-only, so no server code is bundled.
export type { Recommendation, RecommendResponse, Trait, TraitCategory, WatchProvider } from "@/lib/recommend";

export interface Movie {
  id: number;
  title: string;
  year: string | null;
  poster: string | null;
}
