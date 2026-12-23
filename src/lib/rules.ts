import type { DimensionId, Label, Span } from "./types";

/**
 * Deterministic extractors. They run on every request: their quotes are verbatim by construction,
 * so they back up the model and keep working when the model is unavailable.
 */

export interface RuleFinding {
  dimension: DimensionId;
  label: Label;
  value: string;
  quote: string;
  span: Span;
  note: string;
}

const MONTHS = "jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec";
const NUMBER_WORDS = "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|a|an";
const WEEKDAYS = "monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow";

function collect(text: string, re: RegExp, make: (m: RegExpMatchArray, span: Span) => RuleFinding | null): RuleFinding[] {
  const out: RuleFinding[] = [];
  for (const m of text.matchAll(re)) {
    if (m.index === undefined) continue;
    const span = { start: m.index, end: m.index + m[0].length };
    const f = make(m, span);
    if (f) out.push(f);
  }
  return out;
}

export function deadlineRules(text: string): RuleFinding[] {
  const explicitDate = new RegExp(
    [
      `\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?(?:${MONTHS})[a-z]*\\.?(?:,?\\s+\\d{4})?\\b`,
      `\\b(?:${MONTHS})[a-z]*\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?\\b`,
      `\\b\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{2,4}\\b`,
    ].join("|"),
    "gi",
  );
  const relative = new RegExp(
    `\\b(?:within|in|under)\\s+(?:\\d{1,3}|${NUMBER_WORDS})\\s+(?:working\\s+)?(?:day|week|month)s?\\b|\\b(?:by|before|on)\\s+(?:this\\s+|next\\s+)?(?:${WEEKDAYS})\\b`,
    "gi",
  );
  return [
    ...collect(text, explicitDate, (m, span) => ({
      dimension: "deadline",
      label: "confirmed",
      value: `Date mentioned: ${m[0]}`,
      quote: m[0],
      span,
      note: "Check whether this is the delivery date or another date.",
    })),
    ...collect(text, relative, (m, span) => ({
      dimension: "deadline",
      label: "confirmed",
      value: `Timeline: ${m[0]}`,
      quote: m[0],
      span,
      note: "A relative date. Turn it into a calendar date in the brief.",
    })),
  ];
}

const MONEY = new RegExp(
  [
    // ₹15,000 / Rs. 15k / INR 2 lakh / $500
    "(?:₹|\\brs\\.?|\\binr|\\$|\\busd)\\s*\\d[\\d,]*(?:\\.\\d+)?\\s*(?:k|lakh|lakhs|lac|l)?(?![\\p{L}\\p{N}])",
    // 15000 rupees / 15k / 2 lakh / 15000/-
    "\\b\\d[\\d,]*(?:\\.\\d+)?\\s*(?:k|lakh|lakhs|lac|rupees|rs|inr|/-)(?![\\p{L}\\p{N}])",
  ].join("|"),
  "giu",
);
const HAS_CURRENCY = /₹|\brs\b|\brs\.|\binr\b|\$|\busd\b|rupees|\/-/i;
const BUDGET_CONTEXT = /\b(budget|pay|paying|price|cost|rate|charge|charges|fee|fees|offer|spend|amount)\b/i;
const APPROX = /\b(around|approx\.?|approximately|roughly|about|nearly|close to|somewhere around|lagbhag)\s*$|~\s*$/i;
const CAP = /\b(under|below|up\s?to|upto|max|maximum|not more than|within)\s*$/i;

export function budgetRules(text: string): RuleFinding[] {
  return collect(text, MONEY, (m, span) => {
    const before = text.slice(Math.max(0, span.start - 40), span.start);
    // A bare "15k" counts only near a money word: "10k followers" is not a budget.
    if (!HAS_CURRENCY.test(m[0]) && !BUDGET_CONTEXT.test(before + text.slice(span.end, span.end + 20))) return null;
    const near = text.slice(Math.max(0, span.start - 25), span.start);
    const approx = near.match(APPROX);
    if (approx && approx.index !== undefined) {
      const start = span.start - (near.length - approx.index);
      const quote = text.slice(start, span.end);
      return {
        dimension: "budget",
        label: "unclear",
        value: `Approximate budget: ${quote}`,
        quote,
        span: { start, end: span.end },
        note: "An approximate figure. Agree the exact amount and what it covers.",
      };
    }
    const cap = near.match(CAP);
    if (cap && cap.index !== undefined) {
      const start = span.start - (near.length - cap.index);
      const quote = text.slice(start, span.end);
      return {
        dimension: "budget",
        label: "confirmed",
        value: `Budget limit: ${quote}`,
        quote,
        span: { start, end: span.end },
        note: "A ceiling, not an agreed price.",
      };
    }
    return {
      dimension: "budget",
      label: "confirmed",
      value: `Budget: ${m[0]}`,
      quote: m[0],
      span,
      note: "Check whether this covers everything or only the build.",
    };
  });
}

const DELIVERABLE_UNITS =
  "pages?|screens?|videos?|reels?|posts?|articles?|blogs?|logos?|designs?|banners?|flyers?|posters?|thumbnails?|shorts|sections?|templates?";

export function countRules(text: string): RuleFinding[] {
  const deliverables = new RegExp(
    `\\b(?:\\d{1,3}|${NUMBER_WORDS})\\s*(?:-\\s*)?(?:${DELIVERABLE_UNITS})\\b`,
    "gi",
  );
  const revisions = new RegExp(
    `\\b(?:\\d{1,2}|${NUMBER_WORDS})\\s+(?:(?:revision|edit)\\s+rounds?|(?:rounds?\\s+of\\s+)?(?:revisions?|changes|edits|iterations|corrections))\\b`,
    "gi",
  );
  return [
    ...collect(text, deliverables, (m, span) => {
      // "a page" or "an article" is not a count.
      if (/^(a|an)\s/i.test(m[0])) return null;
      return {
        dimension: "deliverables",
        label: "confirmed",
        value: `Quantity: ${m[0]}`,
        quote: m[0],
        span,
        note: "",
      };
    }),
    ...collect(text, revisions, (m, span) => ({
      dimension: "revisions",
      label: "confirmed",
      value: `Revisions: ${m[0]}`,
      quote: m[0],
      span,
      note: "",
    })),
  ];
}

export function runRules(text: string): RuleFinding[] {
  return [...deadlineRules(text), ...budgetRules(text), ...countRules(text)];
}
