"use client";

/* eslint-disable @next/next/no-img-element -- TMDB posters are already sized by the CDN */

import { useEffect, useRef, useState } from "react";
import { PawPrint, WolfHead } from "./art";
import { CheckIcon, ClockIcon, ExternalIcon, EyeOffIcon, PlayIcon, PlusIcon, SparkIcon, StarIcon, XIcon } from "./icons";
import type { Recommendation, WatchProvider } from "./types";

/** User's own services first, then by popularity. */
function sortMine(ps: WatchProvider[], mine: number[]) {
  return [...ps].sort((a, b) => Number(mine.includes(b.id)) - Number(mine.includes(a.id)));
}

function formatRuntime(min: number | null) {
  if (!min) return null;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h}h ${m.toString().padStart(2, "0")}m` : `${m}m`;
}

export function ResultCard({
  r,
  index,
  onOpen,
  onSeen,
  myServices,
}: {
  r: Recommendation;
  index: number;
  onOpen: () => void;
  onSeen: () => void;
  myServices: number[];
}) {
  const why = r.aiReason ?? r.reasons[0];
  const streams = sortMine(r.watch?.stream ?? [], myServices);
  return (
    <li className="group/card relative animate-rise" style={{ animationDelay: `${Math.min(index, 12) * 35}ms` }}>
      <button
        onClick={onOpen}
        className="group block w-full text-left"
        aria-label={`${r.title}${r.year ? ` (${r.year})` : ""}, ${r.score}% match. Show details`}
      >
        <div className="relative aspect-[2/3] overflow-hidden rounded-2xl bg-night-800 shadow-lg shadow-black/40 ring-1 ring-white/10 transition duration-300 group-hover:-translate-y-1 group-hover:shadow-xl group-hover:shadow-black/60 group-hover:ring-amber-glow-400/40">
          {r.poster ? (
            <img
              src={r.poster}
              alt=""
              loading="lazy"
              className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="flex h-full items-center justify-center p-4 text-center font-display text-lg text-mist-300">
              {r.title}
            </div>
          )}
          <span
            title={`${r.score}% match with what your pack shares`}
            className="absolute left-2 top-2 rounded-full bg-night-950/85 px-2 py-0.5 text-[11px] font-bold text-amber-glow-300 ring-1 ring-amber-glow-400/30 backdrop-blur"
          >
            {r.score}% match
          </span>
          {r.imdbRating !== null && (
            <span
              title={`IMDb rating: ${r.imdbRating.toFixed(1)} out of 10`}
              className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-night-950/85 px-2 py-0.5 text-[11px] font-semibold text-mist-100 ring-1 ring-white/10 backdrop-blur"
            >
              <StarIcon className="h-3 w-3 text-amber-glow-400" />
              <span className="text-mist-400">IMDb</span> {r.imdbRating.toFixed(1)}
            </span>
          )}
        </div>
        <div className="mt-2.5 px-0.5">
          <h3 className="line-clamp-1 font-display font-semibold text-mist-50 group-hover:text-amber-glow-200">
            {r.title}
          </h3>
          <p className="text-xs text-mist-400">
            {[r.year, formatRuntime(r.runtime)].filter(Boolean).join(" · ")}
          </p>
          {why && <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-mist-300">{why}</p>}
          {streams.length > 0 && (
            <div className="mt-2 flex items-center gap-1.5" aria-label={`Streaming on ${streams.map((p) => p.name).join(", ")}`}>
              {streams.slice(0, 4).map((p) =>
                p.logo ? (
                  <img
                    key={p.id}
                    src={p.logo}
                    alt=""
                    title={p.name}
                    className={`h-5 w-5 rounded-md ${
                      myServices.includes(p.id) ? "ring-2 ring-amber-glow-400" : "opacity-75"
                    }`}
                  />
                ) : null,
              )}
              {streams.length > 4 && <span className="text-[11px] text-mist-500">+{streams.length - 4}</span>}
            </div>
          )}
        </div>
      </button>
      {/* Sits over the poster's bottom edge; a sibling of the card button so it can be its own button. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 aspect-[2/3]">
        <button
          onClick={onSeen}
          title="Seen it: hide this and show another"
          aria-label={`Seen ${r.title}: hide it and show another`}
          className="pointer-events-auto absolute bottom-2 right-2 inline-flex items-center gap-1.5 rounded-full bg-night-950/85 px-2.5 py-1 text-[11px] font-semibold text-mist-100 ring-1 ring-white/15 backdrop-blur transition hover:bg-night-950 hover:text-white focus:opacity-100 sm:opacity-0 sm:group-hover/card:opacity-100"
        >
          <EyeOffIcon className="h-3.5 w-3.5" />
          Seen it
        </button>
      </div>
    </li>
  );
}

export function ResultsSkeleton() {
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 lg:grid-cols-4">
      {Array.from({ length: 8 }, (_, i) => (
        <li key={i} aria-hidden="true">
          <div className="aspect-[2/3] animate-pulse rounded-2xl bg-night-800" style={{ animationDelay: `${i * 90}ms` }} />
          <div className="mt-3 h-4 w-3/4 animate-pulse rounded bg-night-800" />
          <div className="mt-2 h-3 w-1/3 animate-pulse rounded bg-night-800" />
        </li>
      ))}
    </ul>
  );
}

const TRAIL_MESSAGES = [
  "Sniffing out what your pack shares…",
  "Picking up the scent…",
  "Following the trail…",
  "Rounding up the best matches…",
];

/** Pawprints walking across while results load. */
export function LoadingTrail() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((x) => (x + 1) % TRAIL_MESSAGES.length), 1800);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="flex flex-col items-center gap-3 py-6" role="status" aria-live="polite">
      <div className="flex gap-3">
        {Array.from({ length: 6 }, (_, k) => (
          <span key={k} style={{ transform: `translateY(${k % 2 ? 6 : -6}px) rotate(90deg)` }}>
            <PawPrint className="h-5 w-5 animate-paw text-amber-glow-400" style={{ animationDelay: `${k * 0.22}s` }} />
          </span>
        ))}
      </div>
      <p className="text-sm text-mist-400">{TRAIL_MESSAGES[i]}</p>
    </div>
  );
}

export function EmptyTrail({ hasFilters }: { hasFilters: boolean }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-3xl border border-white/[0.07] bg-night-850/70 px-6 py-12 text-center">
      <WolfHead className="h-14 w-14 opacity-80" />
      <h3 className="font-display text-xl font-semibold text-mist-50">The trail went cold</h3>
      <p className="max-w-md text-sm text-mist-400">
        {hasFilters
          ? "Your tweaks or rating filters ruled everything out. Try loosening them, or ignore a shared trait above."
          : "Try ignoring a shared trait above, or swap a movie in your pack."}
      </p>
    </div>
  );
}

/** Details drawer: right-side panel on desktop, bottom sheet on mobile. */
export function MovieDrawer({
  r,
  onClose,
  onAddToPack,
  inPack,
  packFull,
  myServices,
  region,
  onSeen,
}: {
  r: Recommendation;
  onClose: () => void;
  onAddToPack: () => void;
  onSeen: () => void;
  inPack: boolean;
  packFull: boolean;
  myServices: number[];
  region: string;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const facts = [r.year, formatRuntime(r.runtime), r.genres.slice(0, 3).join(", ")].filter(Boolean);

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby="drawer-title">
      <button aria-label="Close" onClick={onClose} className="absolute inset-0 bg-night-950/70 backdrop-blur-sm" />
      <div className="absolute inset-x-0 bottom-0 max-h-[88dvh] animate-rise overflow-y-auto rounded-t-3xl border-t border-white/10 bg-night-900 shadow-2xl sm:inset-y-0 sm:left-auto sm:right-0 sm:max-h-none sm:w-[28rem] sm:rounded-none sm:border-l sm:border-t-0">
        <div className="relative h-44 overflow-hidden sm:h-52">
          {r.backdrop ? (
            <img src={r.backdrop} alt="" className="h-full w-full object-cover opacity-70" />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-night-700 to-night-900" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-night-900 via-night-900/40 to-transparent" />
          <button
            ref={closeRef}
            onClick={onClose}
            aria-label="Close details"
            className="absolute right-3 top-3 rounded-full bg-night-950/80 p-2 text-mist-200 ring-1 ring-white/10 backdrop-blur hover:text-white"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="relative -mt-20 px-5 pb-8">
          <div className="flex items-end gap-4">
            {r.poster && (
              <img
                src={r.poster}
                alt=""
                className="h-36 w-24 flex-none rounded-xl object-cover shadow-xl shadow-black/60 ring-1 ring-white/10"
              />
            )}
            <div className="min-w-0 pb-1">
              <h2 id="drawer-title" className="font-display text-2xl font-semibold leading-tight text-mist-50">
                {r.title}
              </h2>
              <p className="mt-1 text-sm text-mist-400">{facts.join(" · ")}</p>
            </div>
          </div>

          <button
            onClick={onAddToPack}
            disabled={inPack || packFull}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-glow-400 px-5 py-3 font-semibold text-night-950 transition hover:bg-amber-glow-300 disabled:cursor-not-allowed disabled:bg-night-700 disabled:text-mist-400"
          >
            {inPack ? <CheckIcon className="h-4 w-4" /> : <PlusIcon className="h-4 w-4" />}
            {inPack ? "Already in your pack" : packFull ? "Pack is full (5): remove one to add this" : "Add to pack & hunt"}
          </button>
          {!inPack && !packFull && (
            <p className="mt-1.5 text-center text-xs text-mist-500">Adds it to your pack and finds more like the new mix.</p>
          )}
          <button
            onClick={onSeen}
            className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-white/10 px-5 py-2.5 text-sm font-semibold text-mist-200 transition hover:border-white/25 hover:text-mist-50"
          >
            <EyeOffIcon className="h-4 w-4" />
            Seen it: hide it and show another
          </button>

          {r.overview && (
            <p className="mt-5 text-[15px] leading-relaxed text-mist-200">{r.overview}</p>
          )}

          <div className="mt-5 flex flex-wrap gap-2 text-sm">
            <span className="rounded-full bg-amber-glow-400/15 px-3 py-1 font-semibold text-amber-glow-200 ring-1 ring-amber-glow-400/30">
              {r.score}% match
            </span>
            {r.imdbRating !== null && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/5 px-3 py-1 text-mist-200 ring-1 ring-white/10">
                <StarIcon className="h-3.5 w-3.5 text-amber-glow-400" /> IMDb {r.imdbRating.toFixed(1)}
              </span>
            )}
            {r.tmdbRating !== null && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/5 px-3 py-1 text-mist-200 ring-1 ring-white/10">
                <StarIcon className="h-3.5 w-3.5 text-frost-400" /> TMDB {r.tmdbRating.toFixed(1)}
              </span>
            )}
            {r.runtime && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/5 px-3 py-1 text-mist-200 ring-1 ring-white/10">
                <ClockIcon className="h-3.5 w-3.5 text-mist-400" /> {formatRuntime(r.runtime)}
              </span>
            )}
          </div>

          <section className="mt-6">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-mist-500">Why it&apos;s on the trail</h3>
            {r.matched.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {r.matched.map((m) => (
                  <span key={m} className="rounded-full bg-frost-400/10 px-2.5 py-0.5 text-xs text-frost-200 ring-1 ring-frost-400/30">
                    {m}
                  </span>
                ))}
              </div>
            )}
            <ul className="mt-3 space-y-2 text-sm text-mist-200">
              {r.aiReason && (
                <li className="flex gap-2">
                  <SparkIcon className="mt-0.5 h-4 w-4 flex-none text-amber-glow-400" />
                  {r.aiReason}
                </li>
              )}
              {r.reasons.map((reason) => (
                <li key={reason} className="flex gap-2">
                  <PawPrint className="mt-0.5 h-4 w-4 flex-none text-mist-500" />
                  {reason}
                </li>
              ))}
            </ul>
          </section>

          <section className="mt-6">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-mist-500">
              Where to watch <span className="normal-case tracking-normal">({region})</span>
            </h3>
            {r.watch && (r.watch.stream.length || r.watch.rent.length || r.watch.buy.length) ? (
              <div className="mt-2.5 space-y-2.5">
                {(
                  [
                    ["Stream", r.watch.stream],
                    ["Rent", r.watch.rent],
                    ["Buy", r.watch.buy],
                  ] as const
                ).map(([label, list]) =>
                  list.length ? (
                    <div key={label} className="flex items-start gap-3">
                      <span className="w-14 flex-none pt-1 text-xs text-mist-500">{label}</span>
                      <div className="flex flex-wrap gap-1.5">
                        {sortMine(list, myServices).slice(0, 8).map((p) => {
                          const mine = myServices.includes(p.id);
                          return (
                            <span
                              key={p.id}
                              className={`inline-flex items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-2.5 text-xs ring-1 ${
                                mine ? "bg-amber-glow-400/10 text-amber-glow-200 ring-amber-glow-400/40" : "bg-white/5 text-mist-200 ring-white/10"
                              }`}
                            >
                              {p.logo ? <img src={p.logo} alt="" className="h-5 w-5 rounded-full" /> : null}
                              {p.name}
                              {mine && <CheckIcon className="h-3 w-3" />}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  ) : null,
                )}
                {r.watch.link && (
                  <a
                    href={r.watch.link}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs text-mist-400 hover:text-mist-100"
                  >
                    See all options <ExternalIcon className="h-3 w-3" />
                  </a>
                )}
                <p className="text-[11px] text-mist-500">Streaming data by JustWatch.</p>
              </div>
            ) : (
              <p className="mt-2 text-sm text-mist-400">Not available to stream, rent or buy in {region} right now.</p>
            )}
          </section>

          <div className="mt-7 flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 text-sm">
              {r.trailerUrl ? (
                <a
                  href={r.trailerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-glow-400/40 bg-amber-glow-400/10 px-3 py-2 font-semibold text-amber-glow-200 transition hover:border-amber-glow-400/70 hover:bg-amber-glow-400/20"
                >
                  <PlayIcon className="h-3.5 w-3.5" />
                  Trailer
                </a>
              ) : (
                <span className="inline-flex items-center justify-center rounded-xl border border-white/[0.06] px-3 py-2 text-mist-500">
                  No trailer found
                </span>
              )}
              {[
                { href: r.letterboxdUrl, label: "Letterboxd" },
                { href: r.imdbUrl, label: "IMDb" },
                { href: `https://www.themoviedb.org/movie/${r.id}`, label: "TMDB" },
              ]
                .filter((l): l is { href: string; label: string } => Boolean(l.href))
                .map((l) => (
                  <a
                    key={l.label}
                    href={l.href}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/10 px-3 py-2 text-mist-300 transition hover:border-white/25 hover:text-mist-50"
                  >
                    {l.label}
                    <ExternalIcon className="h-3.5 w-3.5" />
                  </a>
                ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
