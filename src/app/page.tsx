import WolfpackPicks from "@/components/WolfpackPicks";
import { omdbEnabled } from "@/lib/omdb";
import { aiEnabled } from "@/lib/steer";

// Read env at request time so toggling keys on the host doesn't need a rebuild.
export const dynamic = "force-dynamic";

export default function Home() {
  return <WolfpackPicks features={{ ai: aiEnabled(), imdb: omdbEnabled() }} />;
}
