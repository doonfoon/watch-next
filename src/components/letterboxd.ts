"use client";

// Letterboxd history, read from the member's own data export (and optionally their public feed).
// Everything stays in this browser; only "title|year" keys are sent with a hunt to filter results.

import { strFromU8, unzipSync } from "fflate";
import { useCallback, useEffect, useRef, useState } from "react";
import { titleKey } from "@/lib/titles";

export interface LbFilm {
  title: string;
  year: string | null;
}

export interface RatedFilm extends LbFilm {
  /** Letterboxd stars, 0.5–5. Liked-but-unrated films count as half a star above the viewer's average. */
  rating: number;
  liked?: boolean;
  /** When it was rated, YYYY-MM-DD. */
  date?: string | null;
}

export interface WatchlistFilm extends LbFilm {
  /** When it was added, YYYY-MM-DD. */
  added: string | null;
}

export interface FeedFilm extends LbFilm {
  tmdbId: number | null;
}

export interface LetterboxdData {
  /** Films from the export: watched.csv + diary.csv + ratings.csv, de-duplicated. */
  films: LbFilm[];
  fileName: string | null;
  importedAt: string | null;
  username: string | null;
  feed: FeedFilm[];
  feedCheckedAt: string | null;
  /** Hide watched films from results. */
  hide: boolean;
  /** Star ratings and likes from the export (ratings.csv + likes/films.csv). */
  ratings?: RatedFilm[];
  /** watchlist.csv. */
  watchlist?: WatchlistFilm[];
}

const STORAGE_KEY = "wolfpack:letterboxd:v1";
const FEED_REFRESH_MS = 30 * 60 * 1000;

export const EMPTY_LETTERBOXD: LetterboxdData = {
  films: [],
  fileName: null,
  importedAt: null,
  username: null,
  feed: [],
  feedCheckedAt: null,
  hide: true,
};

/** Minimal RFC 4180 CSV parser: quoted fields, escaped quotes, commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((x) => x.trim()));
}

/** Films (Name + Year columns) from one Letterboxd CSV. */
function filmsFromCsv(text: string): LbFilm[] {
  const [header, ...rows] = parseCsv(text);
  if (!header) return [];
  const name = header.findIndex((h) => h.trim().toLowerCase() === "name");
  const year = header.findIndex((h) => h.trim().toLowerCase() === "year");
  if (name < 0) return [];
  return rows
    .map((r) => ({ title: (r[name] ?? "").trim(), year: year >= 0 ? (r[year] ?? "").trim() || null : null }))
    .filter((f) => f.title);
}

function column(header: string[], name: string) {
  return header.findIndex((h) => h.trim().toLowerCase() === name);
}

/** ratings.csv / likes: Name, Year, Rating (optional). */
function ratedFromCsv(text: string, liked: boolean): RatedFilm[] {
  const [header, ...rows] = parseCsv(text);
  if (!header) return [];
  const [name, year, rating, date] = [column(header, "name"), column(header, "year"), column(header, "rating"), column(header, "date")];
  if (name < 0) return [];
  return rows
    .map((r) => ({
      title: (r[name] ?? "").trim(),
      year: year >= 0 ? (r[year] ?? "").trim() || null : null,
      rating: rating >= 0 ? Number(r[rating]) || 0 : 0,
      liked,
      date: date >= 0 ? (r[date] ?? "").trim().slice(0, 10) || null : null,
    }))
    .filter((f) => f.title && (f.rating > 0 || liked));
}

function watchlistFromCsv(text: string): WatchlistFilm[] {
  const [header, ...rows] = parseCsv(text);
  if (!header) return [];
  const [name, year, date] = [column(header, "name"), column(header, "year"), column(header, "date")];
  if (name < 0) return [];
  return rows
    .map((r) => ({ title: (r[name] ?? "").trim(), year: year >= 0 ? (r[year] ?? "").trim() || null : null, added: date >= 0 ? (r[date] ?? "").trim() || null : null }))
    .filter((f) => f.title);
}

export class LetterboxdImportError extends Error {}

/** Read a Letterboxd export: the .zip as downloaded, or a single CSV from inside it. */
export async function readLetterboxdExport(
  file: File,
): Promise<{ films: LbFilm[]; ratings: RatedFilm[]; watchlist: WatchlistFilm[]; sources: string[] }> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const texts: [string, string][] = [];
  const isZip = buf[0] === 0x50 && buf[1] === 0x4b; // "PK"

  if (isZip) {
    let entries: Record<string, Uint8Array>;
    try {
      entries = unzipSync(buf, {
        filter: (f) =>
          (/(^|\/)(watched|diary|ratings|watchlist)\.csv$/i.test(f.name) || /(^|\/)likes\/films\.csv$/i.test(f.name)) &&
          !/(^|\/)deleted\//i.test(f.name),
      });
    } catch {
      throw new LetterboxdImportError("That .zip couldn't be opened. Try downloading the export again.");
    }
    for (const [path, data] of Object.entries(entries)) {
      texts.push([/likes\/films\.csv$/i.test(path) ? "likes.csv" : path.split("/").pop()!, strFromU8(data)]);
    }
    if (!texts.some(([n]) => /^(watched|diary|ratings)\.csv$/i.test(n))) {
      throw new LetterboxdImportError(
        "That .zip doesn't look like a Letterboxd export (no watched.csv inside). Make sure you used Export your data on letterboxd.com.",
      );
    }
  } else if (/\.csv$/i.test(file.name) || file.type.includes("csv") || file.type.startsWith("text/")) {
    texts.push([file.name, new TextDecoder().decode(buf)]);
  } else {
    throw new LetterboxdImportError("Please choose the .zip file from Letterboxd (or watched.csv from inside it).");
  }

  const seen = new Set<string>();
  const films: LbFilm[] = [];
  const rated = new Map<string, RatedFilm>();
  let watchlist: WatchlistFilm[] = [];
  for (const [name, text] of texts) {
    const lower = name.toLowerCase();
    if (lower === "watchlist.csv") {
      watchlist = watchlistFromCsv(text);
      continue;
    }
    if (lower === "ratings.csv" || lower === "likes.csv") {
      for (const f of ratedFromCsv(text, lower === "likes.csv")) {
        const k = titleKey(f.title, f.year);
        const prev = rated.get(k);
        rated.set(k, {
          ...f,
          rating: prev?.rating || f.rating,
          date: prev?.date || f.date,
          liked: Boolean(prev?.liked || f.liked),
        });
      }
      if (lower === "likes.csv") continue; // liking a film doesn't always mean it was logged as watched
    }
    for (const f of filmsFromCsv(text)) {
      const k = titleKey(f.title, f.year);
      if (!seen.has(k)) {
        seen.add(k);
        films.push(f);
      }
    }
  }
  if (!films.length && !watchlist.length) {
    throw new LetterboxdImportError("No films found in that file. Is it the right export?");
  }
  const realRatings = [...rated.values()].filter((f) => f.rating > 0);
  const avg = realRatings.reduce((a, f) => a + f.rating, 0) / Math.max(1, realRatings.length) || 3.5;
  // A like with no stars: treat it as a bit above their own average.
  const ratings = [...rated.values()].map((f) => ({ ...f, rating: f.rating || Math.min(5, Math.round((avg + 0.5) * 2) / 2) }));
  // A single watchlist.csv on its own is fine too: there's just nothing to hide.
  const watchedKeys = new Set(films.map((f) => titleKey(f.title, f.year)));
  watchlist = watchlist.filter((f) => !watchedKeys.has(titleKey(f.title, f.year)));
  return { films, ratings, watchlist, sources: texts.map(([n]) => n) };
}

/** Letterboxd history saved on this device, plus the public feed refresh. */
export function useLetterboxd() {
  const [data, setData] = useState<LetterboxdData>(EMPTY_LETTERBOXD);
  const loaded = useRef(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setData({ ...EMPTY_LETTERBOXD, ...(JSON.parse(raw) as Partial<LetterboxdData>) });
    } catch {}
    loaded.current = true;
  }, []);

  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {}
  }, [data]);

  const refreshFeed = useCallback(async (username: string): Promise<{ ok: boolean; error?: string; count?: number }> => {
    try {
      const res = await fetch(`/api/letterboxd?user=${encodeURIComponent(username)}`);
      const json = await res.json();
      if (!res.ok) return { ok: false, error: json.error ?? "Couldn't reach Letterboxd" };
      const feed: FeedFilm[] = json.films.map((f: FeedFilm) => ({ title: f.title, year: f.year, tmdbId: f.tmdbId }));
      setData((d) => ({ ...d, username, feed, feedCheckedAt: new Date().toISOString() }));
      return { ok: true, count: feed.length };
    } catch {
      return { ok: false, error: "Couldn't reach Letterboxd" };
    }
  }, []);

  // Keep recent watches current: re-check the public feed at most every 30 minutes.
  useEffect(() => {
    if (!data.username) return;
    const last = data.feedCheckedAt ? Date.parse(data.feedCheckedAt) : 0;
    if (Date.now() - last > FEED_REFRESH_MS) refreshFeed(data.username);
    // Only on load / when the username changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.username]);

  const connected = data.films.length > 0 || data.feed.length > 0;
  const keys = useCallback(
    () => [...new Set([...data.films, ...data.feed].map((f) => titleKey(f.title, f.year)))],
    [data.films, data.feed],
  );
  const feedIds = data.feed.map((f) => f.tmdbId).filter((x): x is number => Number.isInteger(x));

  return { data, setData, connected, keys, feedIds, refreshFeed };
}
