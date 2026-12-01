# Wolfpack Picks 🐺

*Run with the pack.* 
Pick 2–5 movies you're in the mood for (3 works best). Wolfpack Picks works out **what they have in
common** (genres, themes and vibe, directors, writers, cast, era, language) and finds movies that
share that thread, not just ones similar to one of them.

- **Two ways to find a movie** (chosen at the top of the page):
  - **Start from favorites:** pick 2–5 movies and get 24 matches (everything below).
  - **Swipe hunt:** no movies needed. Pick a genre (or two) and an optional era, then swipe:
    → want to watch, ← nope, ↑ seen it & loved it, ↓ skip (plus undo). The "brain"
    (`src/components/swipeBrain.ts`) separates taste from "seen it", opens with familiar films
    that cover different styles, then shifts from exploring to exploiting a Rocchio-style taste
    profile (IDF-weighted tags; diversity penalty so cards don't repeat). Tailored picks are fetched
    after 2, 5 and 9 positives. A taste meter shows confidence; it finishes around 15 swipes
    (max 30, or "Pick for me" any time after 6) and reveals **Tonight's pick**: a film you haven't
    swiped, chosen from fresh candidates and nudged away from blockbusters if you've seen lots of
    them. Not feeling it / Seen it / Keep swiping / Lock it in. Pack night is listed as coming soon.
- **What they have in common:** shown as tags before the results. Switch off anything you don't
  care about ("ignore the era") and the results update.
- **"Like these, but…":** "funnier", "under 2 hours", "not in English", "from the 80s",
  "hidden gems", "not like Tenet", "set on a boat"… Understood by built-in rules, so it's free
  (`src/lib/modifiers.ts`). Anything else is tried as a TMDB theme keyword; if an Anthropic key is
  configured, Claude handles whatever the rules can't.
- **Pack summary:** one line describing the common thread, e.g. "1990s crime thrillers with themes
  of heist and nonlinear timeline, plus a Quentin Tarantino streak."
- **Where to watch:** each result shows which services stream it in your country (TMDB, data by
  JustWatch). Pick your services once (saved on your device) and optionally show only what you can
  stream.
- **Seen it:** hide a movie you've seen and the next match takes its spot. The list is saved on
  your device and left out of every future hunt (with undo and a clear button).
- **Letterboxd import:** drop in your Letterboxd data export (the .zip from Settings → Data) to hide
  everything you've logged. Add your username to also pick up films you log later (reads your
  public diary feed). Read in the browser and saved on your device; only title + year keys are sent
  with a search to filter results.
- **Trailers:** each movie's panel links to its official trailer (TMDB video data).
- **Must-haves:** tap a shared trait to require it, tap again to ignore it.
- **Minimum IMDb / TMDB rating filters.** IMDb ratings come from OMDb. *(IMDb optional)*
- **One-off searches:** nothing is saved; swap a movie out or start over any time. Click any
  result for details and **Add to pack** to keep exploring from it.
- **Shareable hunts:** the URL captures your pack, tweaks and filters; "Share this hunt" copies it.
- **40 ready-made packs** (Heist night, Cozy Ghibli, Time loops…) plus **Surprise me** / **Random pack**
  buttons that load a random one and start the hunt.

Built with Next.js (App Router) + TypeScript + Tailwind, using data from [TMDB](https://www.themoviedb.org/).

## Letterboxd pick

A third way in: import your Letterboxd export (the .zip, read in the browser) and get one movie for tonight.

How the pick is scored (`src/lib/lbpick.ts`), a hybrid of three signals:

1. **Personal taste weights.** Each rating is centred on your own average (a 4★ from a harsh rater counts more), likes add a little, recent ratings count more, and films you rated below average count against what they resemble.
2. **Content profile.** Directors, lead cast, keywords, genres and decade from everything you rated, carrying those weights. Directors and keywords count most, genres least.
3. **Collaborative votes.** TMDB's recommendations for each rated film are votes (disliked films vote against), damped by popularity so blockbusters don't win by default.

A gentle personal-level nudge: if the films you love mostly sit around, say, 8 on TMDB, picks well below that lose a little ground (10% weight; anything at or above your level is unaffected).

**Pick again** never repeats anything shown this visit, and treats the pick and runners-up you moved past as mild negative feedback, so the next batch leans away from what they had in common. Changing a filter resets that feedback; "Seen it" films don't count against.

Very common TMDB keywords ("murder", "love", "police") count less and never appear as reasons.

Signals are normalised and blended (the watchlist leans on the profile, "Something new" on votes), the pick is a softmax draw from the top five, and runners-up are chosen to differ from it (MMR). If your favourites barely cover a chosen genre, the genre's best-loved films are added and ranked by your profile.

- **From my watchlist:** a random slice of about 50 watchlist films, filtered by genre, length, era and streaming services.
- **Something new:** candidates come from the votes, minus anything you've logged.

Code: `src/lib/lbpick.ts`, `/api/lbpick`, `src/components/LetterboxdPick.tsx`. The import now also keeps ratings.csv, likes/films.csv and watchlist.csv.

## Daily games

`/games` has four quick movie games, the same for everyone each day (UTC), numbered from Daily #1 on 2026-11-29:

- **Cast Reveal**: the top-billed cast appears least famous first; name the movie in as few actors as you can. Still stuck? Hints: genre, year, director, then the character names.
- **Year Dart**: five posters; slide to the release year. Up to 5,000 points each, 25,000 total.
- **Pixel Poster**: a blocky poster gets sharper after each wrong guess (or when you ask). Seven looks, from 1,000 points down to 100.
- **Double Feature**: ten pairs, one question each: higher rating, came out first, longer, or bigger box office. One miss ends the run.

Puzzles come from `/api/daily` (`src/lib/daily.ts`): a seeded random pick from TMDB's ~200 most-voted movies, so every visitor gets the same set. Progress is saved in the browser (`wolfpack:daily:<date>`), and the end screen shows an overall score out of 100 and copies a plain-text score card to share.

Icons are hand-drawn SVGs in `src/components/glyphs.tsx` (no emoji in the UI).

## Getting started

1. Get a free TMDB API key: create an account, then go to **Settings → API**.
2. Copy the env file and paste in your **API Read Access Token** (or the v3 API key):
   ```bash
   cp .env.example .env.local
   ```
   Optional keys (features hide themselves when a key is missing):
   - `OMDB_API_KEY` for IMDb ratings and the IMDb filter (free tier: 1,000 lookups/day;
     one recommendation uses up to ~25–60).
   - `ANTHROPIC_API_KEY` (not required): "Like these, but…" works without it. With a key, Claude
     interprets only the phrases the built-in rules don't understand, then re-ranks the results.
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
4. **"But…" steering:** rules turn phrases into genres to favor/avoid, runtime, year, language and
   popularity limits, and theme keywords; these add candidates, filter them, and add a "fit" term to
   the score. "Not like X" looks X up and penalizes what X has that none of your picks do. With
   an Anthropic key, Claude handles phrases the rules don't recognise and re-ranks the top 30.
5. **Rating filters** are applied last, walking down the ranked list until 24 results pass.
6. **Explain** each result with the shared traits it matches, plus "Directed by Quentin
   Tarantino, like Reservoir Dogs, Pulp Fiction" and similar.

## API limits

- **TMDB:** no daily quota, only a per-second rate limit. Responses are cached for 24h; a 429 is
  retried twice, then the user sees "The movie database is busy right now".
- **OMDb (IMDb ratings), free key: 1,000 lookups/day.** Ratings are looked up only when needed
  (for filtering, or for the cards on screen via `GET /api/imdb`); successful lookups are cached
  for a day, errors never are. When OMDb reports its daily limit, the site stops asking for an
  hour, skips the IMDb filter and says so. Look for `[omdb]` / `[tmdb]` lines in Vercel → Logs.

## Project layout

```
src/lib/tmdb.ts               TMDB API client (cached for 24h)
src/lib/omdb.ts               IMDb ratings via OMDb
src/lib/modifiers.ts          "Like these, but…" rules (free)
src/lib/steer.ts              optional Claude fallback for phrases the rules don't understand
src/lib/recommend.ts          common thread, candidates, scoring, filters
src/app/api/search/route.ts   GET  /api/search?q=...
src/app/api/recommend/route.ts POST /api/recommend { movies, disabledTraits?, modifier?, minImdb?, minTmdb? }
src/app/api/letterboxd/route.ts GET /api/letterboxd?user=NAME (public diary feed, not stored)
src/app/api/providers/route.ts GET  /api/providers?region=US (streaming services list)
src/app/api/deck/route.ts     POST /api/deck { genres, era?, … } (Swipe hunt starter deck)
src/lib/deck.ts               builds the genre deck
src/app/api/imdb/route.ts     GET  /api/imdb?ids=tt… (ratings for cards on screen)
src/app/api/movies/route.ts   GET  /api/movies?ids=... (restores shared links)
src/components/WolfpackPicks.tsx  the page: hero, pack, refine, results, share
src/components/{SearchBox,Pack,Refine,Traits,Results,ModeMenu,SwipeMode,SwipeHunt}.tsx  UI pieces
src/components/art.tsx        hand-drawn SVG: wolf logo, howling wolf, night scene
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
