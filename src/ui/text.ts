import { DIMENSION_BY_ID, PROJECT_TYPE_BY_ID } from "../lib/dimensions";
import type { BriefField, ChecklistItem, DimensionId, Finding, ProjectTypeId, Question } from "../lib/types";

/** A finding as the UI holds it: the API's finding plus what the freelancer did to it. */
export interface UiFinding extends Finding {
  edited?: boolean;
  /** Added by the freelancer: from a call, or from a later client message applied in the scope guard. */
  origin?: "call" | "message";
}

export interface Segment {
  start: number;
  end: number;
  /** Findings whose span covers this piece of text (several when spans overlap). */
  ids: string[];
}

/** Cuts the text at every span boundary, so overlapping spans become separate, non-overlapping pieces. */
export function segmentText(length: number, spans: { id: string; start: number; end: number }[]): Segment[] {
  const valid = spans
    .map((s) => ({ id: s.id, start: Math.max(0, s.start), end: Math.min(length, s.end) }))
    .filter((s) => s.end > s.start);
  const cuts = [...new Set([0, length, ...valid.flatMap((s) => [s.start, s.end])])].sort((a, b) => a - b);
  const out: Segment[] = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const [start, end] = [cuts[i], cuts[i + 1]];
    out.push({ start, end, ids: valid.filter((s) => s.start <= start && s.end >= end).map((s) => s.id) });
  }
  return out;
}

/** Drops a dimension's Missing placeholder, once the freelancer adds what the client actually said about it. */
export function withoutMissing(findings: UiFinding[], dimension: DimensionId): UiFinding[] {
  return findings.filter((f) => !(f.dimension === dimension && f.label === "missing"));
}

export function projectTypeLabel(type: ProjectTypeId): string {
  return PROJECT_TYPE_BY_ID[type].label;
}

export function dimensionTitle(dimension: DimensionId): string {
  return DIMENSION_BY_ID[dimension].title;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function briefMarkdown(title: string, brief: BriefField[], checklist: ChecklistItem[], version?: number): string {
  const lines = [`# Project brief: ${title}${version ? ` (version ${version})` : ""}`, ""];
  lines.push("Only what the client confirmed. Everything else is “To be confirmed”.", "");
  for (const f of brief) {
    const evidence = f.evidence.length ? ` (client: ${f.evidence.map((q) => `“${q}”`).join(", ")})` : "";
    lines.push(`- **${f.title}:** ${f.value}${evidence}`);
  }
  if (checklist.length) {
    lines.push("", "## Deliverables checklist", "");
    for (const c of checklist) lines.push(`- [ ] ${c.text}`);
  }
  return lines.join("\n");
}

export function questionsList(questions: Question[]): string {
  return questions.map((q, i) => `${i + 1}. ${q.text}`).join("\n");
}

export function questionsWhatsApp(questions: Question[]): string {
  return [
    "Hi! Thanks for the details. Before I share a quote, a few quick questions:",
    "",
    questionsList(questions),
    "",
    "Thanks!",
  ].join("\n");
}
