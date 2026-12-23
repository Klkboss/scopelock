import { distance } from "fastest-levenshtein";
import type { Span } from "./types";

/**
 * Quote verification. A quote counts only if it can be found in the source text.
 *
 * 1. Exact: after normalising case, curly quotes, dashes and whitespace, the quote appears in the source.
 * 2. Snapped: the model slightly misquoted (a typo, a dropped word). fastest-levenshtein finds the
 *    closest stretch of the source; if it is at least SNAP_THRESHOLD similar, the quote is replaced
 *    by the source's own words, so what we show is always verbatim.
 * 3. Not found: anything else. The caller must not treat it as something the client said.
 */

export const SNAP_THRESHOLD = 0.88;
const MIN_QUOTE_CHARS = 2;

export type QuoteStatus = "exact" | "snapped" | "not_found";

export interface QuoteCheck {
  status: QuoteStatus;
  /** Verbatim text from the source, or null when not found. */
  quote: string | null;
  span: Span | null;
  similarity: number;
}

interface Normalized {
  text: string;
  /** map[i] = index in the original string of normalised character i. */
  map: number[];
}

const CHAR_MAP: Record<string, string> = {
  "\u2018": "'",
  "\u2019": "'",
  "\u201A": "'",
  "\u201B": "'",
  "\u201C": '"',
  "\u201D": '"',
  "\u201E": '"',
  "\u2013": "-",
  "\u2014": "-",
  "\u2212": "-",
  "\u00A0": " ",
};

export function normalize(input: string): Normalized {
  let text = "";
  const map: number[] = [];
  let lastWasSpace = true; // trims leading whitespace
  for (let i = 0; i < input.length; i++) {
    let ch = CHAR_MAP[input[i]] ?? input[i];
    if (/\s/.test(ch)) {
      if (lastWasSpace) continue;
      ch = " ";
      lastWasSpace = true;
    } else {
      lastWasSpace = false;
      ch = ch.toLowerCase();
    }
    text += ch;
    map.push(i);
  }
  if (text.endsWith(" ")) {
    text = text.slice(0, -1);
    map.pop();
  }
  return { text, map };
}

function stripOuterQuotes(q: string): string {
  return q.trim().replace(/^["'\u201C\u201D\u2018\u2019]+|["'\u201C\u201D\u2018\u2019]+$/g, "").trim();
}

function toOriginalSpan(n: Normalized, start: number, endExclusive: number): Span {
  return { start: n.map[start], end: n.map[endExclusive - 1] + 1 };
}

/** Start positions of words in the normalised text. */
function wordStarts(t: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < t.length; i++) {
    if (t[i] !== " " && (i === 0 || t[i - 1] === " ")) out.push(i);
  }
  return out;
}

function wordEnds(t: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < t.length; i++) {
    if (t[i] !== " " && (i === t.length - 1 || t[i + 1] === " ")) out.push(i + 1);
  }
  return out;
}

export function verifyQuote(source: string, rawQuote: string | null | undefined): QuoteCheck {
  const notFound: QuoteCheck = { status: "not_found", quote: null, span: null, similarity: 0 };
  if (!rawQuote) return notFound;
  const cleaned = stripOuterQuotes(rawQuote);
  if (cleaned.length < MIN_QUOTE_CHARS) return notFound;

  const src = normalize(source);
  const q = normalize(cleaned).text;
  if (!q || !src.text) return notFound;

  const at = src.text.indexOf(q);
  if (at >= 0) {
    const span = toOriginalSpan(src, at, at + q.length);
    return { status: "exact", quote: source.slice(span.start, span.end), span, similarity: 1 };
  }

  // Fuzzy: compare the quote with every stretch of the source that starts and ends on a word
  // boundary and is within ±30% of the quote's length.
  const starts = wordStarts(src.text);
  const ends = wordEnds(src.text);
  const minLen = Math.max(1, Math.floor(q.length * 0.7));
  const maxLen = Math.ceil(q.length * 1.3);
  let best = { sim: 0, start: -1, end: -1 };
  for (const s of starts) {
    for (const e of ends) {
      const len = e - s;
      if (len < minLen) continue;
      if (len > maxLen) break;
      const d = distance(q, src.text.slice(s, e));
      const sim = 1 - d / Math.max(q.length, len);
      if (sim > best.sim) best = { sim, start: s, end: e };
    }
  }
  if (best.start >= 0 && best.sim >= SNAP_THRESHOLD) {
    // Don't carry the sentence's punctuation into the quote unless the model's quote had it.
    let end = best.end;
    while (end > best.start + 1 && /[.,;:!?]/.test(src.text[end - 1]) && !q.endsWith(src.text[end - 1])) end--;
    const span = toOriginalSpan(src, best.start, end);
    return { status: "snapped", quote: source.slice(span.start, span.end), span, similarity: best.sim };  }
  return { ...notFound, similarity: best.sim };
}

export function spansOverlap(a: Span, b: Span): boolean {
  return a.start < b.end && b.start < a.end;
}
