# watch-next

Tell it a few movies you love, get recommendations for what to watch next — matched on
**genre, vibe (themes/mood/setting), directors, writers and cast**.

Built with Next.js (App Router) + TypeScript + Tailwind, using data from [TMDB](https://www.themoviedb.org/).

## Getting started

1. Get a free TMDB API key: create an account, then go to **Settings → API**.
2. Copy the env file and paste in your **API Read Access Token** (or the v3 API key):
   ```bash
   cp .env.example .env.local
   ```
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
4. **Explain** each result: "Directed by Denis Villeneuve (Arrival)", "Same vibe: artificial
   intelligence, dystopia", etc.

## Project layout

```
src/lib/tmdb.ts               TMDB API client (cached for 24h)
src/lib/recommend.ts          taste profile + scoring
src/app/api/search/route.ts   GET  /api/search?q=...
src/app/api/recommend/route.ts POST /api/recommend { ids: number[], weights? }
src/app/page.tsx              the UI
```

## Ideas for next steps

- Hide movies you've already seen / "not interested" buttons
- Filter by decade, runtime or streaming availability (TMDB `watch/providers`)
- Shareable URLs for a set of picks
- Deploy to Vercel (add `TMDB_READ_ACCESS_TOKEN` as an environment variable)

---

This product uses the TMDB API but is not endorsed or certified by TMDB.
