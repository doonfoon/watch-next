# watch-next

Pick 2–5 movies you're in the mood for (3 works best). watch-next works out **what they have in
common** (genres, themes and vibe, directors, writers, cast, era, language) and finds movies that
share that thread, not just ones similar to one of them.

- **What they have in common:** shown as tags before the results. Switch off anything you don't
  care about ("ignore the era") and the results update.
- **"Like these, but…":** "shorter", "funnier", "not like Tenet"… Claude turns it into search
  hints, then re-ranks the top matches by reading their synopses. *(optional)*
- **Minimum IMDb / TMDB rating filters.** IMDb ratings come from OMDb. *(IMDb optional)*
- **One-off searches:** nothing is saved; swap a movie out or start over any time.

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

1. **Find the common thread** (`src/lib/recommend.ts`): every genre, TMDB keyword (the "vibe",
   e.g. *heist*, *nonlinear timeline*), director, writer, top-billed actor, decade and non-English
   language that at least two of your picks share becomes a trait.
2. **Gather candidates** from TMDB's recommendations/similar lists for each pick, other films by
   shared directors/writers, and discover searches on the shared themes, genres and era.
3. **Score** the best ~45 candidates: 55% how much of the active common thread they have (each
   kind of trait counts once, weighted by how many picks share it), 20% how evenly they resemble
   *all* your picks, 25% buzz (TMDB "fans also liked" from several picks + rating). Candidates with
   almost none of the thread are dropped.
4. **"But…" steering** (optional): Claude extracts genres to boost/avoid, themes, and
   runtime/year limits, which add candidates and filter them; then Claude rates the top 30 for
   fit and the final score blends the common thread (40%) with fit (60%).
5. **Rating filters** are applied last, walking down the ranked list until 24 results pass.
6. **Explain** each result with the shared traits it matches, plus "Directed by Quentin
   Tarantino, like Reservoir Dogs, Pulp Fiction" and similar.

## Project layout

```
src/lib/tmdb.ts               TMDB API client (cached for 24h)
src/lib/omdb.ts               IMDb ratings via OMDb
src/lib/steer.ts              "Like these, but…" via Claude (interpret + rerank)
src/lib/recommend.ts          common thread, candidates, scoring, filters
src/app/api/search/route.ts   GET  /api/search?q=...
src/app/api/recommend/route.ts POST /api/recommend { movies, disabledTraits?, modifier?, minImdb?, minTmdb? }
src/components/WatchNext.tsx  the UI
```

## Ideas for next steps

- Connect Letterboxd (upload your data export): hide movies you've seen, pick from your
  diary sorted by rating
- Group mode: friends add picks via a shared link, rank by the least-happy person
- Filter by decade, runtime or streaming availability (TMDB `watch/providers`)
- Shareable URLs for a set of picks
- Deploy to Vercel (add the keys above as environment variables)

---

This product uses the TMDB API but is not endorsed or certified by TMDB.
