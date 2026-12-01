"use client";

import { useEffect, useRef, useState } from "react";
import { CheckIcon, ExternalIcon, XIcon } from "./icons";
import { LetterboxdImportError, readLetterboxdExport, type useLetterboxd } from "./letterboxd";

type Lb = ReturnType<typeof useLetterboxd>;

const SETTINGS_URL = "https://letterboxd.com/settings/data/";

function ago(iso: string | null): string {
  if (!iso) return "";
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hr${hrs === 1 ? "" : "s"} ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

/** Small summary button that opens the import dialog. */
export function LetterboxdButton({ lb, onClick }: { lb: Lb; onClick: () => void }) {
  const total = new Set([...lb.data.films, ...lb.data.feed].map((f) => `${f.title}|${f.year}`)).size;
  return (
    <button
      onClick={onClick}
      className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-3.5 py-2 text-sm text-mist-200 transition hover:border-white/25 hover:text-mist-50"
    >
      <span aria-hidden="true" className="flex gap-0.5">
        <span className="h-2.5 w-2.5 rounded-full bg-[#ff8000]" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#00e054]" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#40bcf4]" />
      </span>
      {lb.connected ? (
        <span>
          Letterboxd:{" "}
          <span className="text-mist-50">
            {lb.data.hide ? `hiding ${total.toLocaleString()} watched` : `${total.toLocaleString()} films (not hiding)`}
          </span>
        </span>
      ) : (
        <span>Hide movies I&apos;ve watched (Letterboxd)</span>
      )}
    </button>
  );
}

export function LetterboxdImport({ lb, onClose }: { lb: Lb; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [username, setUsername] = useState(lb.data.username ?? "");
  const [feedMsg, setFeedMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const { data, setData } = lb;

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

  async function importFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const { films, ratings, watchlist } = await readLetterboxdExport(file);
      setData((d) => ({
        ...d,
        films: films.length ? films : d.films,
        ratings: ratings.length ? ratings : d.ratings,
        watchlist: watchlist.length ? watchlist : d.watchlist,
        fileName: file.name,
        importedAt: new Date().toISOString(),
        hide: true,
      }));
      const extras = [
        ratings.length ? `${ratings.length.toLocaleString()} ratings and likes` : "",
        watchlist.length ? `${watchlist.length.toLocaleString()} on your watchlist` : "",
      ].filter(Boolean);
      setSuccess(`Imported ${films.length.toLocaleString()} films you've watched${extras.length ? `, plus ${extras.join(" and ")}` : ""}.`);
    } catch (e) {
      setError(e instanceof LetterboxdImportError ? e.message : "Something went wrong reading that file.");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function connectUsername() {
    const name = username.trim().replace(/^@/, "").replace(/^https?:\/\/(www\.)?letterboxd\.com\//, "").replace(/\/.*$/, "");
    if (!name) return;
    setFeedMsg(null);
    setBusy(true);
    const res = await lb.refreshFeed(name);
    setBusy(false);
    if (res.ok) {
      setUsername(name);
      setFeedMsg({ ok: true, text: `Connected. Found ${res.count} recent ${res.count === 1 ? "entry" : "entries"} in your diary.` });
    } else {
      setFeedMsg({ ok: false, text: res.error ?? "Couldn't connect." });
    }
  }

  const step = "flex h-6 w-6 flex-none items-center justify-center rounded-full text-xs font-bold";

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby="lb-title">
      <button aria-label="Close" onClick={onClose} className="absolute inset-0 bg-night-950/70 backdrop-blur-sm" />
      <div className="absolute inset-x-0 bottom-0 max-h-[90dvh] animate-rise overflow-y-auto rounded-t-3xl border-t border-white/10 bg-night-900 p-5 shadow-2xl sm:inset-auto sm:left-1/2 sm:top-1/2 sm:max-h-[90dvh] sm:w-[36rem] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:border sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="lb-title" className="font-display text-xl font-semibold text-mist-50">
              Connect your Letterboxd
            </h2>
            <p className="mt-1 text-sm text-mist-400">
              Bring in your Letterboxd data once. We skip everything you&apos;ve logged, and Letterboxd pick uses your
              ratings and watchlist. It all stays in this browser.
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

        {/* Step 1 */}
        <ol className="mt-6 space-y-6">
          <li className="flex gap-3">
            <span className={`${step} bg-amber-glow-400 text-night-950`}>1</span>
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold text-mist-50">Download your data from Letterboxd</h3>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-mist-300">
                <li>
                  On the <strong className="text-mist-100">Letterboxd website</strong> (the phone app can&apos;t
                  export), sign in.
                </li>
                <li>
                  Go to <strong className="text-mist-100">Settings → Data</strong>, or use the button below.
                </li>
                <li>
                  Click <strong className="text-mist-100">Export your data</strong> and confirm. A{" "}
                  <strong className="text-mist-100">.zip</strong> file downloads, named something like{" "}
                  <code className="rounded bg-night-800 px-1 text-xs text-mist-200">letterboxd-yourname-2026-….zip</code>.
                </li>
              </ol>
              <a
                href={SETTINGS_URL}
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-white/10 px-3 py-1.5 text-sm text-mist-200 transition hover:border-white/25 hover:text-mist-50"
              >
                Open Letterboxd data settings <ExternalIcon className="h-3.5 w-3.5" />
              </a>
            </div>
          </li>

          {/* Step 2 */}
          <li className="flex gap-3">
            <span className={`${step} bg-amber-glow-400 text-night-950`}>2</span>
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold text-mist-50">Add that file here</h3>
              <p className="mt-1 text-sm text-mist-400">No need to unzip it. (watched.csv from inside it works too.)</p>
              <button
                onClick={() => fileRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  importFile(e.dataTransfer.files[0]);
                }}
                disabled={busy}
                className={`mt-3 flex w-full flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed px-4 py-7 text-center transition ${
                  dragging
                    ? "border-amber-glow-400 bg-amber-glow-400/10"
                    : "border-night-500 hover:border-amber-glow-400/60 hover:bg-white/[0.02]"
                }`}
              >
                <span className="font-semibold text-mist-100">
                  {busy ? "Reading…" : data.films.length ? "Drop a newer export to update" : "Drop the .zip here"}
                </span>
                <span className="text-sm text-mist-400">or tap to choose the file</span>
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".zip,.csv,application/zip,text/csv"
                className="hidden"
                onChange={(e) => importFile(e.target.files?.[0])}
              />
              {error && <p className="mt-2 text-sm text-red-300">{error}</p>}
              {success && (
                <p className="mt-2 flex items-center gap-1.5 text-sm text-emerald-300">
                  <CheckIcon className="h-4 w-4" /> {success}
                </p>
              )}
              {data.films.length > 0 && !success && (
                <p className="mt-2 flex items-center gap-1.5 text-sm text-mist-300">
                  <CheckIcon className="h-4 w-4 text-emerald-400" />
                  {data.films.length.toLocaleString()} watched
                  {data.ratings?.length ? `, ${data.ratings.length.toLocaleString()} rated` : ""}
                  {data.watchlist?.length ? `, ${data.watchlist.length.toLocaleString()} on watchlist` : ""} · imported {ago(data.importedAt)}
                  {data.fileName ? <span className="truncate text-mist-500"> · {data.fileName}</span> : null}
                </p>
              )}
            </div>
          </li>

          {/* Step 3 */}
          <li className="flex gap-3">
            <span className={`${step} bg-night-700 text-mist-200`}>3</span>
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold text-mist-50">
                Keep it up to date <span className="text-sm font-normal text-mist-500">optional</span>
              </h3>
              <p className="mt-1 text-sm text-mist-400">
                The export is a snapshot. Add your username and we&apos;ll also check your public diary each visit, so
                films you log later (even tonight) are hidden too. Your profile needs to be public.
              </p>
              <div className="mt-3 flex gap-2">
                <div className="flex min-w-0 flex-1 items-center rounded-xl border border-white/10 bg-night-850 px-3 focus-within:border-amber-glow-400/70">
                  <span className="text-sm text-mist-500">letterboxd.com/</span>
                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && connectUsername()}
                    placeholder="username"
                    aria-label="Letterboxd username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    className="w-full min-w-0 bg-transparent py-2 text-mist-50 outline-none placeholder:text-mist-500"
                  />
                </div>
                <button
                  onClick={connectUsername}
                  disabled={busy || !username.trim()}
                  className="rounded-xl bg-night-700 px-4 text-sm font-semibold text-mist-100 transition hover:bg-night-600 disabled:opacity-50"
                >
                  {data.username && data.username === username.trim() ? "Refresh" : "Connect"}
                </button>
              </div>
              {feedMsg && (
                <p className={`mt-2 text-sm ${feedMsg.ok ? "text-emerald-300" : "text-red-300"}`}>{feedMsg.text}</p>
              )}
              {data.username && !feedMsg && (
                <p className="mt-2 text-sm text-mist-400">
                  Connected as <span className="text-mist-200">{data.username}</span> · {data.feed.length} recent entries ·
                  checked {ago(data.feedCheckedAt)}
                </p>
              )}
            </div>
          </li>
        </ol>

        {(data.films.length > 0 || data.username) && (
          <label className="mt-6 flex items-center justify-between gap-4 rounded-2xl border border-white/[0.07] bg-night-850 p-4">
            <span>
              <span className="block font-semibold text-mist-100">Hide films I&apos;ve watched</span>
              <span className="block text-sm text-mist-400">Turn off to see everything again, without removing your data.</span>
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={data.hide}
              onChange={(e) => setData((d) => ({ ...d, hide: e.target.checked }))}
              className="h-6 w-11 flex-none cursor-pointer appearance-none rounded-full bg-night-600 transition before:block before:h-5 before:w-5 before:translate-x-0.5 before:rounded-full before:bg-mist-100 before:transition checked:bg-amber-glow-400 checked:before:translate-x-[1.375rem]"
            />
          </label>
        )}

        <div className="mt-5 rounded-2xl bg-night-850/60 p-4 text-xs leading-relaxed text-mist-400">
          <strong className="text-mist-200">What happens to your data:</strong> the file is read right here in your
          browser. We keep only film titles and years, saved on this device. They&apos;re sent along with each search just to
          filter the results, and never stored on our server. Matching is by title and year, so a rare remake or
          same-name film might be hidden by mistake.
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          {data.films.length > 0 || data.username ? (
            <button
              onClick={() => {
                setData((d) => ({ ...d, films: [], ratings: [], watchlist: [], fileName: null, importedAt: null, username: null, feed: [], feedCheckedAt: null }));
                setUsername("");
                setSuccess(null);
                setFeedMsg(null);
              }}
              className="text-sm text-mist-400 underline-offset-4 hover:text-red-300 hover:underline"
            >
              Remove my Letterboxd data
            </button>
          ) : (
            <span className="text-xs text-mist-500">Letterboxd is a trademark of Letterboxd Limited. Not affiliated.</span>
          )}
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
