# watch-next

Tell it a few movies you love (and a few you didn't), get recommendations for what to watch
next — matched on **genre, vibe (themes/mood/setting), directors, writers and cast**.

- **Loved / didn't like:** disliked movies steer results away from what sets them apart from
  the ones you love, and results that still resemble them carry a ⚠ warning.
- **"Like these, but…":** type "funnier", "set in space", "under 2 hours"… and Claude turns it
  into search hints, then re-ranks the top matches by reading their synopses. *(optional)*
- **Minimum IMDb / TMDB rating filters.** IMDb ratings come from OMDb. *(IMDb optional)*

Built with Next.js (App Router) + TypeScript + Tailwind, using data from [TMDB](https://www.themoviedb.org/).

## Getting started

1. Get a free TMDB API key: create an account, then go to **Settings → API**.
2. Copy the env file and paste in your **API Read Access Token** (or the v3 API key):
   ```bash
   cp .env.example .env.local
   ```
   Optional keys (features hide themselves when a key is missing):
   - `OMDB_API_KEY` for IMDb ratings and the IMDb filter (free tier: 1,000 lookups/day;
     one recommendation uses up to ~25–60).
   - `ANTHROPIC_API_KEY` for "Like these, but…". Each steered request makes two small Claude
     calls (a few cents at most) and adds several seconds.
3. Install and run:
   ```bash
   npm install
   npm run dev
   ```
4. Open http://localhost:3000.

## How recommendations work

All TMDB calls happen server-side (`src/app/api/*`), so your key is never sent to the browser.

1. **Build a taste profile** from your picks (`src/lib/recommend.ts`): their genres, TMDB keywords
   (the "vibe" — e.g. *dystopia*, *heist*, *coming of age*), directors, writers and top-billed cast,
   remembering which of your movies each one came from.
2. **Gather candidates** from TMDB's recommendations/similar lists for each pick, the other films of
   your picks' directors and writers, and a keyword-based discover search.
3. **Score** the best ~45 candidates against your profile. Each signal is 0–1 and weighted by the
   "What matters to you" sliders, plus a small boost for movies TMDB says fans of your picks also
   liked and for well-rated films.
4. **Dislikes:** features of your disliked movies that your loved ones *don't* share (e.g. a
   director, themes) reduce a candidate's score by up to 70%.
5. **"But…" steering** (optional): Claude extracts genres to boost/avoid, themes, and
   runtime/year limits, which add candidates and filter them; then Claude rates the top 30 for
   fit and the final score blends taste (40%) with fit (60%).
6. **Rating filters** are applied last, walking down the ranked list until 24 results pass.
7. **Explain** each result: "Directed by Denis Villeneuve (Arrival)", "Same vibe: artificial
   intelligence, dystopia", etc.

## Project layout

```
src/lib/tmdb.ts               TMDB API client (cached for 24h)
src/lib/omdb.ts               IMDb ratings via OMDb
src/lib/steer.ts              "Like these, but…" via Claude (interpret + rerank)
src/lib/recommend.ts          taste profile, dislikes, scoring, filters
src/app/api/search/route.ts   GET  /api/search?q=...
src/app/api/recommend/route.ts POST /api/recommend { loved, hated?, weights?, modifier?, minImdb?, minTmdb? }
src/components/WatchNext.tsx  the UI
```

## Ideas for next steps

- Hide movies you've already seen / "not interested" buttons
- Group mode: friends add picks via a shared link, rank by the least-happy person
- Filter by decade, runtime or streaming availability (TMDB `watch/providers`)
- Shareable URLs for a set of picks
- Deploy to Vercel (add the keys above as environment variables)

---

This product uses the TMDB API but is not endorsed or certified by TMDB.
