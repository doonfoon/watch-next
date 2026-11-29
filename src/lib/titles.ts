// Match films across sources (Letterboxd exports vs TMDB) by title + year, since
// Letterboxd's CSVs don't include TMDB ids. Safe to import on client and server.

/** "The Amélie & Co.'s WALL·E!" → "amelie and cos wall e" */
export function normalizeTitle(title: string): string {
  return title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // strip accents
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/^(the|a|an) /, "");
}

/** Key used for matching, e.g. "seven psychopaths|2012". */
export function titleKey(title: string, year: string | number | null | undefined): string {
  return `${normalizeTitle(title)}|${year ?? ""}`;
}

/** True if the film is in the set, allowing the year to be off by one (festival vs release year). */
export function inTitleSet(set: Set<string>, title: string, year: string | null | undefined): boolean {
  const t = normalizeTitle(title);
  const y = Number(year);
  if (!t) return false;
  if (!y) return set.has(`${t}|`);
  return set.has(`${t}|${y}`) || set.has(`${t}|${y - 1}`) || set.has(`${t}|${y + 1}`);
}
