import { z } from "zod";

export const DIMENSION_IDS = [
  "purpose",
  "deliverables",
  "features",
  "content",
  "design",
  "platform",
  "integrations",
  "deadline",
  "budget",
  "revisions",
  "acceptance",
  "handover",
] as const;
export type DimensionId = (typeof DIMENSION_IDS)[number];

export const PROJECT_TYPE_IDS = ["website", "app", "branding", "video", "writing", "other"] as const;
export type ProjectTypeId = (typeof PROJECT_TYPE_IDS)[number];

export const LABELS = ["confirmed", "unclear", "missing"] as const;
export type Label = (typeof LABELS)[number];

export interface Span {
  start: number;
  end: number;
}

/** Where a finding came from: the model, a deterministic rule, or the project-type checklist. */
export type FindingSource = "model" | "rules" | "checklist";

export interface Finding {
  id: string;
  dimension: DimensionId;
  label: Label;
  /** Short statement of what the client said (confirmed/unclear) or what needs deciding (missing). */
  value: string;
  /** Exact text from the (masked) request. Always present for confirmed and unclear findings. */
  quote: string | null;
  /** Position of the quote in `maskedText`. */
  span: Span | null;
  note: string;
  source: FindingSource;
}

export interface Question {
  id: string;
  dimension: DimensionId;
  findingIds: string[];
  text: string;
  priority: number;
}

export interface BriefField {
  dimension: DimensionId;
  title: string;
  /** Confirmed details only, or the literal "To be confirmed". */
  value: string;
  status: "confirmed" | "to_be_confirmed";
  /** Client quotes behind a confirmed value. */
  evidence: string[];
}

export interface ChecklistItem {
  id: string;
  text: string;
  status: "confirmed" | "to_be_confirmed";
  findingIds: string[];
}

/** What happened in the AI step. Never contains the API key. */
export interface AiInfo {
  /** Calls made to the AI service for this request, retries included (0 when the AI step is not configured). */
  attempts: number;
  /** The service rate-limited at least one call (HTTP 429/503), even if a retry then worked. */
  rateLimited: boolean;
  /** The model id, or null when the AI step is not configured. */
  model: string | null;
}

export interface Analysis {
  version: 1;
  maskedText: string;
  masked: { emails: number; phones: number };
  projectType: ProjectTypeId;
  projectTypeSource: "rules" | "model" | "default";
  /** "model+rules" when the AI step succeeded, "rules-only" when it was skipped or failed. */
  mode: "model+rules" | "rules-only";
  ai: AiInfo;
  findings: Finding[];
  questions: Question[];
  brief: BriefField[];
  checklist: ChecklistItem[];
  warnings: string[];
}

export const TO_BE_CONFIRMED = "To be confirmed";

/* ---------- Scope guard ---------- */

export const VERDICTS = [
  "agreed",
  "clarifies",
  "new_scope",
  "decision_needed",
  "changes",
  "review",
] as const;
export type Verdict = (typeof VERDICTS)[number];

export interface GuardAsk {
  id: string;
  ask: string;
  quote: string | null;
  span: Span | null;
  dimension: DimensionId | null;
  verdict: Verdict;
  reason: string;
  source: "model" | "rules";
}

export interface GuardResult {
  version: 1;
  maskedMessage: string;
  mode: "model+rules" | "rules-only";
  ai: AiInfo;
  asks: GuardAsk[];
  /** Fields the message may settle. Suggestions only: the freelancer decides. */
  suggestedUpdates: { dimension: DimensionId; quote: string; askId: string }[];
  replyDraft: string;
  warnings: string[];
}

/* ---------- Request schemas for the API ---------- */

export const MAX_REQUEST_CHARS = 6000;
export const MAX_MESSAGE_CHARS = 3000;

export const AnalyzeBodySchema = z.object({
  text: z.string().trim().min(1, "Paste a request first.").max(MAX_REQUEST_CHARS),
});

export const BriefFieldSchema = z.object({
  dimension: z.enum(DIMENSION_IDS),
  title: z.string().max(80),
  value: z.string().max(2000),
  status: z.enum(["confirmed", "to_be_confirmed"]),
  evidence: z.array(z.string().max(500)).max(20).default([]),
});

export const GuardBodySchema = z.object({
  projectType: z.enum(PROJECT_TYPE_IDS).default("other"),
  brief: z.array(BriefFieldSchema).min(1).max(DIMENSION_IDS.length),
  message: z.string().trim().min(1, "Paste the client's message first.").max(MAX_MESSAGE_CHARS),
});
