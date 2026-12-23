import { buildBrief, buildChecklist, buildQuestions } from "../src/lib/analyze";
import type { Analysis, Finding, GuardResult } from "../src/lib/types";

export const BAKERY =
  "Hi! Need a website for my bakery: home, menu and a contact page. Should look modern and premium. Need it ASAP, budget around 15k.";

function quoted(id: string, dimension: Finding["dimension"], label: Finding["label"], value: string, quote: string): Finding {
  const start = BAKERY.indexOf(quote);
  if (start < 0) throw new Error(`quote not in request: ${quote}`);
  return { id, dimension, label, value, quote, span: { start, end: start + quote.length }, note: "", source: "model" };
}

const findings: Finding[] = [
  quoted("f1", "purpose", "confirmed", "A website for a bakery", "a website for my bakery"),
  quoted("f2", "deliverables", "confirmed", "Three pages: Home, Menu, Contact", "home, menu and a contact page"),
  quoted("f3", "design", "unclear", "“Modern” and “premium” describe a feeling, not a design", "Should look modern and premium"),
  quoted("f4", "deadline", "unclear", "Wants it as soon as possible, no date given", "Need it ASAP"),
  quoted("f5", "budget", "unclear", "Approximate figure, not an agreed amount", "around 15k"),
  // Overlaps f5, to exercise overlapping highlights.
  quoted("f6", "budget", "confirmed", "Budget in rupees", "budget around 15k"),
  { id: "f7", dimension: "content", label: "missing", value: "Who provides the text, photos and menu", quote: null, span: null, note: "", source: "checklist" },
  { id: "f8", dimension: "revisions", label: "missing", value: "How many rounds of changes are included", quote: null, span: null, note: "", source: "checklist" },
];

export function analysis(overrides: Partial<Analysis> = {}): Analysis {
  return {
    version: 1,
    maskedText: BAKERY,
    masked: { emails: 0, phones: 0 },
    projectType: "website",
    projectTypeSource: "rules",
    mode: "model+rules",
    ai: { attempts: 1, rateLimited: false, model: "test-model" },
    findings,
    questions: buildQuestions(findings, "website"),
    brief: buildBrief(findings, "website"),
    checklist: buildChecklist(findings, "website"),
    warnings: [],
    ...overrides,
  };
}

export const GUARD_MESSAGE = "Looks great! Can you also add a blog and online ordering? We need it live by Friday.";

export function guardResult(): GuardResult {
  const span = (q: string) => ({ start: GUARD_MESSAGE.indexOf(q), end: GUARD_MESSAGE.indexOf(q) + q.length });
  return {
    version: 1,
    maskedMessage: GUARD_MESSAGE,
    mode: "model+rules",
    ai: { attempts: 1, rateLimited: false, model: "test-model" },
    asks: [
      { id: "a1", ask: "Add a blog", quote: "add a blog", span: span("add a blog"), dimension: "deliverables", verdict: "new_scope", reason: "Not one of the three agreed pages.", source: "model" },
      { id: "a2", ask: "Online ordering", quote: "online ordering", span: span("online ordering"), dimension: "features", verdict: "decision_needed", reason: "Features were never agreed.", source: "model" },
      { id: "a3", ask: "Go live by Friday", quote: "We need it live by Friday", span: span("We need it live by Friday"), dimension: "deadline", verdict: "clarifies", reason: "The deadline was still To be confirmed.", source: "model" },
    ],
    suggestedUpdates: [{ dimension: "deadline", quote: "We need it live by Friday", askId: "a3" }],
    replyDraft: "Thanks for your message! A quick note on scope so we stay on the same page:\n• Add a blog: this wasn’t part of the agreed scope.",
    warnings: [],
  };
}
