// "Like these, but…" without AI: a small rule-based parser for the requests people
// actually make ("funnier", "under 2 hours", "not in English", "not like Tenet").
// Anything it doesn't recognise is tried as a TMDB theme keyword ("set on a boat" → boat).

import { GENRES } from "./tmdb";

export interface Steering {
  boostGenreIds: number[];
  avoidGenreIds: number[];
  /** Theme words to look up as TMDB keywords, e.g. "space", "heist". */
  themes: string[];
  maxRuntime: number | null;
  minRuntime: number | null;
  minYear: number | null;
  maxYear: number | null;
  onlyLanguage: string | null; // ISO 639-1, e.g. "ko"
  excludeLanguage: string | null;
  preferObscure: boolean;
}

export interface ParsedModifier {
  steering: Steering;
  /** Titles after "not like …". */
  notLike: string[];
  /** Human-readable list of what we applied, for the UI. */
  understood: string[];
  /** Phrases to try as TMDB theme keywords; unresolved ones end up "not understood". */
  themePhrases: string[];
}

export function emptySteering(): Steering {
  return {
    boostGenreIds: [],
    avoidGenreIds: [],
    themes: [],
    maxRuntime: null,
    minRuntime: null,
    minYear: null,
    maxYear: null,
    onlyLanguage: null,
    excludeLanguage: null,
    preferObscure: false,
  };
}

export function mergeSteering(a: Steering, b: Steering): Steering {
  const uniq = <T,>(xs: T[]) => [...new Set(xs)];
  return {
    boostGenreIds: uniq([...a.boostGenreIds, ...b.boostGenreIds]),
    avoidGenreIds: uniq([...a.avoidGenreIds, ...b.avoidGenreIds]),
    themes: uniq([...a.themes, ...b.themes]),
    maxRuntime: a.maxRuntime ?? b.maxRuntime,
    minRuntime: a.minRuntime ?? b.minRuntime,
    minYear: a.minYear ?? b.minYear,
    maxYear: a.maxYear ?? b.maxYear,
    onlyLanguage: a.onlyLanguage ?? b.onlyLanguage,
    excludeLanguage: a.excludeLanguage ?? b.excludeLanguage,
    preferObscure: a.preferObscure || b.preferObscure,
  };
}

export function isEmptySteering(s: Steering): boolean {
  return JSON.stringify(s) === JSON.stringify(emptySteering());
}

const G = Object.fromEntries(GENRES.map((g) => [g.name, g.id])) as Record<string, number>;

/** Quick-pick chips shown in the UI; every one of these is understood below. */
export const MODIFIER_SUGGESTIONS = [
  "funnier",
  "darker",
  "shorter",
  "more recent",
  "older",
  "less violent",
  "not in English",
  "hidden gems",
];

const LANGUAGES: Record<string, string> = {
  korean: "ko",
  japanese: "ja",
  french: "fr",
  spanish: "es",
  italian: "it",
  german: "de",
  chinese: "zh",
  mandarin: "zh",
  cantonese: "cn",
  hindi: "hi",
  swedish: "sv",
  danish: "da",
  norwegian: "no",
  portuguese: "pt",
  russian: "ru",
  turkish: "tr",
  thai: "th",
  persian: "fa",
};

type Rule = {
  re: RegExp;
  apply: (s: Steering, m: RegExpMatchArray) => string; // returns a label
};

const genreRule = (re: RegExp, label: string, boost: string[], avoid: string[] = []): Rule => ({
  re,
  apply: (s) => {
    s.boostGenreIds.push(...boost.map((g) => G[g]));
    s.avoidGenreIds.push(...avoid.map((g) => G[g]));
    return label;
  },
});

function toMinutes(n: number, unit: string): number {
  return /^h/.test(unit) ? Math.round(n * 60) : Math.round(n);
}

function decadeStart(raw: string): number {
  const n = Number(raw);
  if (raw.length === 4) return n;
  return n <= 30 ? 2000 + n : 1900 + n; // "90s" → 1990, "10s" → 2010
}

const RULES: Rule[] = [
  // --- Tone / genre -------------------------------------------------------
  genreRule(/\b(funn(y|ier)|lighter|light-?hearted|more fun|comed(y|ic)|silly|goofy)\b/, "Funnier", ["Comedy"], ["Horror"]),
  genreRule(/\b(dark(er)?|gritt?(y|ier)|bleak(er)?|grim(mer)?|edgier)\b/, "Darker", ["Thriller", "Crime", "Mystery"], ["Comedy", "Family", "Animation"]),
  genreRule(/\b(scar(y|ier)|creep(y|ier)|horror|spook(y|ier)|terrifying)\b/, "Scarier", ["Horror"]),
  genreRule(/\b(less|not|no|non)[ -]?(violent|violence|gory|gore|bloody)|\b(gentler|softer|wholesome|cozy|cosy)\b/, "Less violent", [], ["Horror", "War", "Action"]),
  genreRule(/\b(more )?action(-packed)?\b|\bexplosions?\b/, "More action", ["Action"]),
  genreRule(/\b(romantic|romance|love story|rom-?com)\b/, "Romantic", ["Romance"]),
  genreRule(/\b(sad(der)?|tear-?jerker|emotional|moving|drama(tic)?)\b/, "More emotional", ["Drama"]),
  genreRule(/\b(for kids|family[- ]friendly|kid[- ]friendly|for the family)\b/, "Family-friendly", ["Family"], ["Horror"]),
  genreRule(/\bnot animated\b|\blive[- ]action\b/, "Not animated", [], ["Animation"]),
  genreRule(/\b(animated|animation|cartoon|anime)\b/, "Animated", ["Animation"]),
  genreRule(/\b(sci-?fi|science fiction|futuristic)\b/, "Sci-fi", ["Science Fiction"]),
  genreRule(/\b(myster(y|ious)|whodunn?it|detective)\b/, "Mystery", ["Mystery"]),
  genreRule(/\b(documentar(y|ies)|true story|real life)\b/, "Documentary", ["Documentary"]),
  genreRule(/\b(fantasy|magical|magic)\b/, "Fantasy", ["Fantasy"]),
  genreRule(/\bwesterns?\b|\bcowboys?\b/, "Western", ["Western"]),
  genreRule(/\b(musical|music)\b/, "Music", ["Music"]),
  genreRule(/\b(war|wartime)\b/, "War", ["War"]),
  genreRule(/\b(historical|period piece|history)\b/, "Historical", ["History"]),
  genreRule(/\b(thriller|suspense(ful)?|tense)\b/, "More suspense", ["Thriller"]),
  {
    re: /\b(set in |in )?(outer )?space\b/,
    apply: (s) => {
      s.boostGenreIds.push(G["Science Fiction"]);
      s.themes.push("space");
      return "Set in space";
    },
  },

  // --- Length -------------------------------------------------------------
  {
    re: /\b(under|less than|below|max(imum)?|shorter than|no longer than)\s*(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m)\b/,
    apply: (s, m) => {
      s.maxRuntime = toMinutes(Number(m[3]), m[4]);
      return `Under ${s.maxRuntime} min`;
    },
  },
  {
    re: /\b(shorter|short|quick|brief)\b/,
    apply: (s) => {
      s.maxRuntime ??= 105;
      return "Shorter (under 1h45)";
    },
  },
  {
    re: /\b(longer|epic)\b/,
    apply: (s) => {
      s.minRuntime = 140;
      return "Longer (2h20+)";
    },
  },

  // --- Era ----------------------------------------------------------------
  {
    re: /\b(after|since|post)\s*(\d{4})\b/,
    apply: (s, m) => {
      s.minYear = Number(m[2]);
      return `After ${m[2]}`;
    },
  },
  {
    re: /\b(before|pre)[ -]?(\d{4})\b/,
    apply: (s, m) => {
      s.maxYear = Number(m[2]) - 1;
      return `Before ${m[2]}`;
    },
  },
  {
    re: /\b(?:from the )?'?(\d{2}|\d{4})'?s\b/,
    apply: (s, m) => {
      const start = decadeStart(m[1]);
      s.minYear = start;
      s.maxYear = start + 9;
      return `${start}s`;
    },
  },
  {
    re: /\b(more recent|recent|newer|modern|latest)\b/,
    apply: (s) => {
      s.minYear ??= new Date().getFullYear() - 12;
      return `Recent (${s.minYear}+)`;
    },
  },
  {
    re: /\b(older|classic|vintage|old-school)\b/,
    apply: (s) => {
      s.maxYear ??= 1989;
      return `Older (before ${s.maxYear + 1})`;
    },
  },

  // --- Language -----------------------------------------------------------
  {
    re: /\b(not in english|non-?english|foreign(-language)?|subtitled|subtitles|international|world cinema)\b/,
    apply: (s) => {
      s.excludeLanguage = "en";
      return "Not in English";
    },
  },
  {
    re: new RegExp(`\\b(${Object.keys(LANGUAGES).join("|")})\\b`),
    apply: (s, m) => {
      s.onlyLanguage = LANGUAGES[m[1]];
      return `${m[1][0].toUpperCase()}${m[1].slice(1)}-language`;
    },
  },

  {
    re: /^(?:only )?(?:in )?english(?: only| language| speaking)?$/,
    apply: (s) => {
      s.onlyLanguage = "en";
      return "English-language";
    },
  },

  // --- Popularity ---------------------------------------------------------
  {
    re: /\b(hidden gems?|underrated|lesser[- ]known|obscure|less popular|under the radar|indie)\b/,
    apply: (s) => {
      s.preferObscure = true;
      return "Hidden gems";
    },
  },
];

const NOT_LIKE = /^(?:but )?(?:not|nothing|nothin'?|unlike|no)\s+(?:like|similar to|as)?\s*(.+)$/;
const FILLER = /^(?:but|and|more|less|something|with|set|in|on|at|about|featuring|involving|a|an|the|that's|thats|that is|lots of|some)\s+/;

/** Split "funnier, under 2 hours and not like Tenet" into phrases. */
function phrases(text: string): string[] {
  return text
    .toLowerCase()
    .split(/,|;|\+|\/|\band\b|\bbut\b|\n/)
    .map((p) => p.trim().replace(/[.!?]+$/, ""))
    .filter(Boolean);
}

export function parseModifier(text: string): ParsedModifier {
  const steering = emptySteering();
  const understood: string[] = [];
  const notLike: string[] = [];
  const themePhrases: string[] = [];

  // "not like X" must be read from the original text to keep the title's casing.
  for (const raw of text.split(/,|;|\n/)) {
    const m = raw.trim().match(/(?:^|\s)(?:not|nothing|unlike)\s+(?:like|similar to|as)\s+(.+)$/i);
    if (!m) continue;
    let title = m[1].replace(/^["“']|["”'.!?]+$/g, "").trim();
    // "not like Tenet and funnier": cut trailing requests we understand, but keep titles like "Harold and Kumar".
    for (let cut = title.search(/\s+(?:and|but)\s+(?!.*\s(?:and|but)\s)/i); cut > 0; ) {
      const rest = title.slice(cut).replace(/^\s+(?:and|but)\s+/i, "").toLowerCase();
      if (!RULES.some((r) => r.re.test(rest))) break;
      title = title.slice(0, cut).trim();
      cut = title.search(/\s+(?:and|but)\s+(?!.*\s(?:and|but)\s)/i);
    }
    notLike.push(title.replace(/["”'.!?]+$/g, "").trim());
  }

  for (const phrase of phrases(text)) {
    if (NOT_LIKE.test(phrase) && /\b(like|similar to|unlike)\b/.test(phrase)) continue; // handled above
    let matchedAny = false;
    for (const rule of RULES) {
      const m = phrase.match(rule.re);
      if (m) {
        const label = rule.apply(steering, m);
        if (!understood.includes(label)) understood.push(label);
        matchedAny = true;
      }
    }
    if (!matchedAny) {
      let theme = phrase;
      while (FILLER.test(theme)) theme = theme.replace(FILLER, "");
      if (theme && /^[a-z][a-z' -]{1,30}$/.test(theme) && theme.split(" ").length <= 3) themePhrases.push(theme);
      else if (phrase) themePhrases.push(phrase); // will be reported as not understood
    }
  }

  for (const t of notLike) understood.push(`Not like ${t}`);

  // Contradictions: a genre both boosted and avoided is just boosted.
  steering.avoidGenreIds = steering.avoidGenreIds.filter((id) => !steering.boostGenreIds.includes(id));
  if (steering.onlyLanguage === "en" && steering.excludeLanguage === "en") steering.onlyLanguage = null;

  return { steering, notLike, understood, themePhrases };
}
