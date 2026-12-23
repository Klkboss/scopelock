import type { DimensionId, Span } from "./types";

export interface VagueTerm {
  term: string;
  dimension: DimensionId;
  /** Why the word can't be built or priced, shown to the freelancer. */
  why: string;
}

const TIME = "doesn’t give a date";
const LOOK = "describes a feeling, not a design";
const SIZE = "doesn’t say how many or which";
const MONEY = "doesn’t fix an amount";
const SCOPE = "doesn’t say what is included";

/** English and Hinglish words that sound like requirements but can’t be built or priced as written. */
export const VAGUE_TERMS: VagueTerm[] = [
  // Time
  { term: "asap", dimension: "deadline", why: TIME },
  { term: "as soon as possible", dimension: "deadline", why: TIME },
  { term: "at the earliest", dimension: "deadline", why: TIME },
  { term: "quickly", dimension: "deadline", why: TIME },
  { term: "quick", dimension: "deadline", why: TIME },
  { term: "urgent", dimension: "deadline", why: TIME },
  { term: "urgently", dimension: "deadline", why: TIME },
  { term: "soon", dimension: "deadline", why: TIME },
  { term: "fast", dimension: "deadline", why: TIME },
  { term: "next week", dimension: "deadline", why: "doesn’t give an exact date" },
  { term: "next month", dimension: "deadline", why: "doesn’t give an exact date" },
  { term: "end of the month", dimension: "deadline", why: "doesn’t give an exact date" },
  { term: "jaldi", dimension: "deadline", why: TIME },
  { term: "jaldi se", dimension: "deadline", why: TIME },
  { term: "jald", dimension: "deadline", why: TIME },
  { term: "turant", dimension: "deadline", why: TIME },
  // Look and feel
  { term: "modern", dimension: "design", why: LOOK },
  { term: "premium", dimension: "design", why: LOOK },
  { term: "sleek", dimension: "design", why: LOOK },
  { term: "clean", dimension: "design", why: LOOK },
  { term: "minimal", dimension: "design", why: LOOK },
  { term: "minimalist", dimension: "design", why: LOOK },
  { term: "professional", dimension: "design", why: LOOK },
  { term: "attractive", dimension: "design", why: LOOK },
  { term: "beautiful", dimension: "design", why: LOOK },
  { term: "stylish", dimension: "design", why: LOOK },
  { term: "elegant", dimension: "design", why: LOOK },
  { term: "catchy", dimension: "design", why: LOOK },
  { term: "trendy", dimension: "design", why: LOOK },
  { term: "fancy", dimension: "design", why: LOOK },
  { term: "eye-catching", dimension: "design", why: LOOK },
  { term: "cool", dimension: "design", why: LOOK },
  { term: "look good", dimension: "design", why: LOOK },
  { term: "accha sa", dimension: "design", why: LOOK },
  { term: "acha sa", dimension: "design", why: LOOK },
  { term: "badhiya", dimension: "design", why: LOOK },
  { term: "mast", dimension: "design", why: LOOK },
  // Scope and features
  { term: "simple", dimension: "features", why: SCOPE },
  { term: "basic", dimension: "features", why: SCOPE },
  { term: "user-friendly", dimension: "features", why: SCOPE },
  { term: "user friendly", dimension: "features", why: SCOPE },
  { term: "something like", dimension: "features", why: SCOPE },
  { term: "similar to", dimension: "features", why: SCOPE },
  { term: "all the features", dimension: "features", why: SCOPE },
  { term: "simple sa", dimension: "features", why: SCOPE },
  // Quantity
  { term: "etc", dimension: "deliverables", why: SIZE },
  { term: "and so on", dimension: "deliverables", why: SIZE },
  { term: "and more", dimension: "deliverables", why: SIZE },
  { term: "a few", dimension: "deliverables", why: SIZE },
  { term: "few", dimension: "deliverables", why: SIZE },
  { term: "several", dimension: "deliverables", why: SIZE },
  { term: "multiple", dimension: "deliverables", why: SIZE },
  { term: "kuch", dimension: "deliverables", why: SIZE },
  { term: "thoda", dimension: "deliverables", why: SIZE },
  // Quality
  { term: "high quality", dimension: "acceptance", why: "doesn’t say how quality will be judged" },
  { term: "best", dimension: "acceptance", why: "doesn’t say how quality will be judged" },
  // Money
  { term: "budget is flexible", dimension: "budget", why: MONEY },
  { term: "flexible budget", dimension: "budget", why: MONEY },
  { term: "budget flexible", dimension: "budget", why: MONEY },
  { term: "negotiable", dimension: "budget", why: MONEY },
  { term: "reasonable", dimension: "budget", why: MONEY },
  { term: "affordable", dimension: "budget", why: MONEY },
  { term: "cheap", dimension: "budget", why: MONEY },
  { term: "low budget", dimension: "budget", why: MONEY },
  { term: "sasta", dimension: "budget", why: MONEY },
];

export interface VagueMatch extends VagueTerm {
  text: string;
  span: Span;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Longest terms first, so "as soon as possible" wins over "soon" and "jaldi se" over "jaldi".
const SORTED = [...VAGUE_TERMS].sort((a, b) => b.term.length - a.term.length);
const PATTERN = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${SORTED.map((t) => escapeRegex(t.term)).join("|")})(?![\\p{L}\\p{N}])`,
  "giu",
);
const BY_TERM = new Map(VAGUE_TERMS.map((t) => [t.term, t]));

/** Finds vague terms as whole words. Overlaps are impossible: the regex consumes the longest match. */
export function findVagueTerms(text: string): VagueMatch[] {
  const out: VagueMatch[] = [];
  for (const m of text.matchAll(PATTERN)) {
    const def = BY_TERM.get(m[0].toLowerCase());
    if (!def || m.index === undefined) continue;
    out.push({ ...def, text: m[0], span: { start: m.index, end: m.index + m[0].length } });
  }
  return out;
}

export function vagueTermsInside(span: Span, matches: VagueMatch[]): VagueMatch[] {
  return matches.filter((v) => v.span.start >= span.start && v.span.end <= span.end);
}
