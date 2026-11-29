import type { Metadata } from "next";
import DailyGames from "@/components/games/DailyGames";

export const metadata: Metadata = {
  title: "Daily movie games · Wolfpack Picks",
  description: "Four quick movie games every day: Cast Reveal, Year Dart, Pixel Poster and Higher or Lower. Share your score with the pack.",
};

export default function GamesPage() {
  return <DailyGames />;
}
