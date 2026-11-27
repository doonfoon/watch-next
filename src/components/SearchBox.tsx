"use client";

/* eslint-disable @next/next/no-img-element -- TMDB posters are already sized by the CDN */

import { forwardRef, useEffect, useId, useRef, useState } from "react";
import { SearchIcon } from "./icons";
import type { Movie } from "./types";

interface Props {
  onPick: (m: Movie) => void;
  inPack: number[];
  full: boolean;
  placeholder: string;
  size?: "lg" | "md";
}

/** Movie search with autocomplete. Arrow keys move, Enter picks, Escape closes. */
export const SearchBox = forwardRef<HTMLInputElement, Props>(function SearchBox(
  { onPick, inPack, full, placeholder, size = "lg" },
  ref,
) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Movie[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reqId = useRef(0);
  const listId = useId();

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }
    const id = ++reqId.current;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
        const json = await res.json();
        if (id !== reqId.current) return;
        if (!res.ok) throw new Error(json.error ?? "Search failed");
        setResults(json.results);
        setActive(0);
        setOpen(true);
        setError(null);
      } catch (e) {
        if (id === reqId.current) setError((e as Error).message);
      } finally {
        if (id === reqId.current) setLoading(false);
      }
    }, 220);
    return () => clearTimeout(t);
  }, [query]);

  function pick(m: Movie) {
    if (inPack.includes(m.id) || full) return;
    onPick(m);
    setQuery("");
    setResults([]);
    setOpen(false);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open || results.length === 0) {
      if (e.key === "ArrowDown" && results.length) setOpen(true);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => (a + 1) % results.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (a - 1 + results.length) % results.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (results[active]) pick(results[active]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  const big = size === "lg";
  const showList = open && query.trim().length >= 2;

  return (
    <div className="relative">
      <div
        className={`flex items-center gap-3 rounded-2xl border border-white/10 bg-night-900/80 shadow-2xl shadow-black/40 backdrop-blur-md transition focus-within:border-amber-glow-400/70 focus-within:bg-night-900 ${
          big ? "px-5 py-4" : "px-4 py-3"
        } ${full ? "opacity-60" : ""}`}
      >
        <SearchIcon className={`flex-none text-mist-400 ${big ? "h-6 w-6" : "h-5 w-5"}`} />
        <input
          ref={ref}
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-activedescendant={showList && results[active] ? `${listId}-${results[active].id}` : undefined}
          aria-autocomplete="list"
          aria-label="Search for a movie to add to your pack"
          value={query}
          disabled={full}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => results.length && setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={onKeyDown}
          placeholder={full ? "Your pack is full (5). Remove one to swap." : placeholder}
          className={`w-full min-w-0 bg-transparent text-mist-50 outline-none placeholder:text-mist-500 ${
            big ? "text-lg sm:text-xl" : "text-base"
          }`}
        />
        {loading && (
          <span className="h-4 w-4 flex-none animate-spin rounded-full border-2 border-mist-500 border-t-amber-glow-400" />
        )}
      </div>

      {showList && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-30 mt-2 max-h-[22rem] w-full overflow-auto rounded-2xl border border-white/10 bg-night-850/95 p-1.5 shadow-2xl shadow-black/60 backdrop-blur-md"
        >
          {results.length === 0 && !loading && (
            <li className="px-3 py-3 text-sm text-mist-400">
              {error ? `Search failed: ${error}` : "No movies found. Try another title."}
            </li>
          )}
          {results.map((m, i) => {
            const added = inPack.includes(m.id);
            return (
              <li
                key={m.id}
                id={`${listId}-${m.id}`}
                role="option"
                aria-selected={i === active}
                aria-disabled={added}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(m)}
                className={`flex cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 ${
                  i === active ? "bg-white/[0.07]" : ""
                } ${added ? "cursor-default opacity-50" : ""}`}
              >
                {m.poster ? (
                  <img src={m.poster} alt="" className="h-14 w-10 flex-none rounded-md object-cover" />
                ) : (
                  <div className="h-14 w-10 flex-none rounded-md bg-night-700" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-mist-50">{m.title}</div>
                  <div className="text-sm text-mist-400">{m.year ?? "Unknown year"}</div>
                </div>
                <span className="flex-none text-xs text-mist-400">{added ? "In pack" : i === active ? "Enter ↵" : ""}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
});
