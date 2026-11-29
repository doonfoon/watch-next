"use client";

/* eslint-disable @next/next/no-img-element -- provider logos come from TMDB's CDN */

import { useEffect, useRef, useState } from "react";
import { CheckIcon, XIcon } from "./icons";
import { TvGlyph } from "./glyphs";

export interface WatchPrefs {
  region: string;
  services: number[];
  onlyMine: boolean;
}

interface ProviderOption {
  id: number;
  name: string;
  logo: string | null;
}

export const REGIONS: [string, string][] = [
  ["US", "United States"],
  ["GB", "United Kingdom"],
  ["CA", "Canada"],
  ["AU", "Australia"],
  ["IE", "Ireland"],
  ["NZ", "New Zealand"],
  ["DE", "Germany"],
  ["FR", "France"],
  ["ES", "Spain"],
  ["IT", "Italy"],
  ["NL", "Netherlands"],
  ["SE", "Sweden"],
  ["NO", "Norway"],
  ["DK", "Denmark"],
  ["FI", "Finland"],
  ["BR", "Brazil"],
  ["MX", "Mexico"],
  ["IN", "India"],
  ["JP", "Japan"],
  ["KR", "South Korea"],
];

const STORAGE_KEY = "wolfpack:watch:v1";

function detectRegion(): string {
  try {
    const code = new Intl.Locale(navigator.language).region;
    if (code && REGIONS.some(([r]) => r === code)) return code;
  } catch {}
  return "US";
}

/** Where-to-watch preferences, remembered on this device. */
export function useWatchPrefs() {
  const [prefs, setPrefs] = useState<WatchPrefs>({ region: "US", services: [], onlyMine: false });
  const loaded = useRef(false);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const p = JSON.parse(saved) as WatchPrefs;
        setPrefs({
          region: typeof p.region === "string" ? p.region : detectRegion(),
          services: Array.isArray(p.services) ? p.services.filter(Number.isInteger) : [],
          onlyMine: Boolean(p.onlyMine),
        });
      } else {
        setPrefs((p) => ({ ...p, region: detectRegion() }));
      }
    } catch {
      setPrefs((p) => ({ ...p, region: detectRegion() }));
    }
    loaded.current = true;
  }, []);
  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {}
  }, [prefs]);
  return [prefs, setPrefs] as const;
}

/** Small summary button that opens the settings dialog. */
export function WatchButton({ prefs, onClick }: { prefs: WatchPrefs; onClick: () => void }) {
  const label = prefs.services.length
    ? `${prefs.services.length} service${prefs.services.length === 1 ? "" : "s"}${prefs.onlyMine ? " · only these" : ""}`
    : "Pick your services";
  return (
    <button
      onClick={onClick}
      className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-3.5 py-2 text-sm text-mist-200 transition hover:border-white/25 hover:text-mist-50"
    >
      <TvGlyph className="h-4 w-4 flex-none text-mist-400" />
      <span>
        Where to watch <span className="text-mist-500">({prefs.region})</span>: <span className="text-mist-50">{label}</span>
      </span>
    </button>
  );
}

export function WatchSettings({
  prefs,
  onChange,
  onClose,
}: {
  prefs: WatchPrefs;
  onChange: (p: WatchPrefs) => void;
  onClose: () => void;
}) {
  const [providers, setProviders] = useState<ProviderOption[] | null>(null);
  const [error, setError] = useState<string | null>(null);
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

  useEffect(() => {
    let cancelled = false;
    setProviders(null);
    setError(null);
    fetch(`/api/providers?region=${prefs.region}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? "Couldn't load services");
        if (!cancelled) setProviders(json.providers);
      })
      .catch((e) => !cancelled && setError((e as Error).message));
    return () => {
      cancelled = true;
    };
  }, [prefs.region]);

  const toggle = (id: number) =>
    onChange({
      ...prefs,
      services: prefs.services.includes(id) ? prefs.services.filter((x) => x !== id) : [...prefs.services, id],
    });

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby="watch-title">
      <button aria-label="Close" onClick={onClose} className="absolute inset-0 bg-night-950/70 backdrop-blur-sm" />
      <div className="absolute inset-x-0 bottom-0 max-h-[88dvh] animate-rise overflow-y-auto rounded-t-3xl border-t border-white/10 bg-night-900 p-5 shadow-2xl sm:inset-auto sm:left-1/2 sm:top-1/2 sm:w-[34rem] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:border">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="watch-title" className="font-display text-xl font-semibold text-mist-50">
              Where do you watch?
            </h2>
            <p className="mt-1 text-sm text-mist-400">
              Pick your services and we&apos;ll show where each movie is streaming. Saved on this device.
            </p>
          </div>
          <button
            ref={closeRef}
            onClick={onClose}
            aria-label="Close"
            className="rounded-full p-2 text-mist-400 ring-1 ring-white/10 hover:text-white"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>

        <label className="mt-5 block text-sm">
          <span className="font-semibold text-mist-300">Country</span>
          <select
            value={prefs.region}
            onChange={(e) => onChange({ ...prefs, region: e.target.value, services: [] })}
            className="mt-1.5 block w-full rounded-xl border border-white/10 bg-night-850 px-3 py-2 text-mist-100 outline-none focus:border-amber-glow-400/70"
          >
            {REGIONS.map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </select>
        </label>

        <fieldset className="mt-5">
          <legend className="text-sm font-semibold text-mist-300">
            Your services{" "}
            <span className="font-normal text-mist-500">{prefs.services.length ? `${prefs.services.length} selected` : ""}</span>
          </legend>
          {error && <p className="mt-2 text-sm text-red-300">{error}</p>}
          {!providers && !error && (
            <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
              {Array.from({ length: 12 }, (_, i) => (
                <div key={i} className="h-16 animate-pulse rounded-xl bg-night-800" />
              ))}
            </div>
          )}
          {providers && (
            <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
              {providers.slice(0, 24).map((p) => {
                const on = prefs.services.includes(p.id);
                return (
                  <button
                    key={p.id}
                    aria-pressed={on}
                    onClick={() => toggle(p.id)}
                    className={`relative flex flex-col items-center gap-1.5 rounded-xl border p-2 text-center transition ${
                      on
                        ? "border-amber-glow-400/70 bg-amber-glow-400/10"
                        : "border-white/[0.07] bg-night-850 hover:border-white/20"
                    }`}
                  >
                    {p.logo ? (
                      <img src={p.logo} alt="" className="h-9 w-9 rounded-lg" />
                    ) : (
                      <span className="h-9 w-9 rounded-lg bg-night-700" />
                    )}
                    <span className="line-clamp-1 text-[11px] text-mist-300">{p.name}</span>
                    {on && (
                      <span className="absolute right-1 top-1 rounded-full bg-amber-glow-400 p-0.5 text-night-950">
                        <CheckIcon className="h-2.5 w-2.5" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </fieldset>

        <label
          className={`mt-5 flex items-center justify-between gap-4 rounded-2xl border border-white/[0.07] bg-night-850 p-4 ${
            prefs.services.length ? "" : "opacity-50"
          }`}
        >
          <span>
            <span className="block font-semibold text-mist-100">Only show what I can stream</span>
            <span className="block text-sm text-mist-400">Hide movies that aren&apos;t on your services.</span>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={prefs.onlyMine && prefs.services.length > 0}
            disabled={!prefs.services.length}
            onChange={(e) => onChange({ ...prefs, onlyMine: e.target.checked })}
            className="h-6 w-11 flex-none cursor-pointer appearance-none rounded-full bg-night-600 transition before:block before:h-5 before:w-5 before:translate-x-0.5 before:rounded-full before:bg-mist-100 before:transition checked:bg-amber-glow-400 checked:before:translate-x-[1.375rem] disabled:cursor-not-allowed"
          />
        </label>

        <div className="mt-5 flex items-center justify-between gap-3">
          <p className="text-xs text-mist-500">Streaming data by JustWatch, via TMDB.</p>
          <button
            onClick={onClose}
            className="rounded-xl bg-amber-glow-400 px-5 py-2.5 font-semibold text-night-950 transition hover:bg-amber-glow-300"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
