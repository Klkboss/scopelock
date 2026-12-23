import { z } from "zod";
import { DIMENSIONS } from "./dimensions";
import { type Sleep, askModel } from "./analyze";
import { type LlmClient, extractJson } from "./llm";
import { maskContacts } from "./mask";
import { GUARD_SYSTEM, guardUserMessage } from "./prompts";
import { verifyQuote } from "./quote";
import { deadlineRules } from "./rules";
import {
  type BriefField,
  type DimensionId,
  type AiInfo,
  type GuardAsk,
  type GuardResult,
  type ProjectTypeId,
  type Span,
  type Verdict,
  DIMENSION_IDS,
  VERDICTS,
} from "./types";

const ModelAskSchema = z.object({
  ask: z.string().trim().min(1).max(200),
  quote: z.string().max(400).nullish(),
  dimension: z.string().nullish(),
  verdict: z.enum(VERDICTS.filter((v) => v !== "review") as [Verdict, ...Verdict[]]),
  reason: z.string().max(300).nullish(),
});
type ModelAsk = z.infer<typeof ModelAskSchema>;

export function parseGuardReply(reply: string): ModelAsk[] {
  let raw: unknown;
  try {
    raw = extractJson(reply);
  } catch {
    throw new Error("the reply was not valid JSON");
  }
  const top = z.object({ asks: z.array(z.unknown()).max(30) }).safeParse(raw);
  if (!top.success) throw new Error('the JSON needs an "asks" array');
  const asks: ModelAsk[] = [];
  for (const item of top.data.asks) {
    const r = ModelAskSchema.safeParse(item);
    if (r.success) asks.push(r.data);
  }
  if (top.data.asks.length > 0 && asks.length === 0) throw new Error("none of the asks matched the required fields");
  return asks;
}

function asDimension(d: string | null | undefined): DimensionId | null {
  return d && (DIMENSION_IDS as readonly string[]).includes(d) ? (d as DimensionId) : null;
}

/**
 * The model proposes a verdict; code checks it against the brief.
 * "agreed" needs a confirmed field, "decision_needed" and "clarifies" need an open one,
 * "changes" needs a confirmed one.
 */
export function reconcileVerdict(
  verdict: Verdict,
  status: BriefField["status"] | undefined,
): { verdict: Verdict; adjusted: string | null } {
  if (verdict === "agreed" && status !== "confirmed") {
    return status === "to_be_confirmed"
      ? { verdict: "decision_needed", adjusted: "That field was never confirmed, so it can’t already be agreed." }
      : { verdict: "review", adjusted: "No confirmed field covers this, so it can’t already be agreed." };
  }
  if (verdict === "decision_needed" && status === "confirmed") {
    return { verdict: "new_scope", adjusted: "The field was already confirmed, so this adds to it." };
  }
  if (verdict === "new_scope" && status === "to_be_confirmed") {
    return { verdict: "decision_needed", adjusted: "That field was still open, so this needs a decision and a price." };
  }
  if (verdict === "clarifies" && status === "confirmed") {
    return { verdict: "review", adjusted: "This touches a field that was already confirmed. Check whether it changes it." };
  }
  if (verdict === "changes" && status !== "confirmed") {
    return status === "to_be_confirmed"
      ? { verdict: "clarifies", adjusted: "The field was still open, so this settles it rather than changing it." }
      : { verdict: "review", adjusted: null };
  }
  return { verdict, adjusted: null };
}

const REQUEST_CUE =
  /\b(can you|could you|would you|please|also|add|include|need|want|change|make it|instead|remove|replace|move|extend|should|we'd like|i'd like|chahiye|karna|kar do|daal do)\b/i;
const SMALL_TALK = /^(hi|hello|hey|thanks|thank you|great|awesome|cool|ok|okay|regards|cheers)[\s!.,]*$/i;

function guessDimension(sentence: string): DimensionId | null {
  const lower = sentence.toLowerCase();
  if (deadlineRules(sentence).length > 0) return "deadline";
  let best: { dim: DimensionId | null; score: number } = { dim: null, score: 0 };
  for (const d of DIMENSIONS) {
    const score = d.keywords.filter((k) => new RegExp(`(^|[^a-z])${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z]|$)`).test(lower)).length;
    if (score > best.score) best = { dim: d.id, score };
  }
  return best.dim;
}

/** Rule mode: every sentence that sounds like a request is flagged for the freelancer to review. */
export function ruleAsks(message: string, statusByDim: Map<DimensionId, BriefField["status"]>): Omit<GuardAsk, "id">[] {
  const out: Omit<GuardAsk, "id">[] = [];
  const re = /[^.!?\n]+[.!?]?/g;
  for (const m of message.matchAll(re)) {
    if (m.index === undefined) continue;
    const raw = m[0];
    const lead = raw.length - raw.trimStart().length;
    const sentence = raw.trim();
    if (!sentence || SMALL_TALK.test(sentence) || !REQUEST_CUE.test(sentence)) continue;
    const span: Span = { start: m.index + lead, end: m.index + lead + sentence.length };
    const dimension = guessDimension(sentence);
    const settlesDeadline = dimension === "deadline" && statusByDim.get("deadline") === "to_be_confirmed";
    out.push({
      ask: sentence,
      quote: sentence,
      span,
      dimension,
      verdict: settlesDeadline ? "clarifies" : "review",
      reason: settlesDeadline
        ? "Gives a date for a deadline that was still open."
        : "Sounds like a request. Check it against the brief.",
      source: "rules",
    });
  }
  return out;
}

const REPLY_LINES: Record<Exclude<Verdict, "review">, (ask: string) => string> = {
  agreed: (a) => `${a}: this is part of what we agreed, so it’s included.`,
  clarifies: (a) => `${a}: noted, I’ll add this to the brief.`,
  new_scope: (a) => `${a}: this wasn’t part of the agreed scope, so I’ll send a separate quote before starting it.`,
  decision_needed: (a) => `${a}: we hadn’t decided this yet. Let’s agree the details and the price before I add it.`,
  changes: (a) => `${a}: this changes what we agreed. Can we confirm the effect on the timeline and cost first?`,
};

export function draftReply(asks: GuardAsk[]): string {
  const lines = asks
    .filter((a): a is GuardAsk & { verdict: Exclude<Verdict, "review"> } => a.verdict !== "review")
    .map((a) => `• ${REPLY_LINES[a.verdict](a.ask.replace(/[.!?]+$/, ""))}`);
  if (lines.length === 0) return "";
  return ["Thanks for your message! A quick note on scope so we stay on the same page:", ...lines, "Let me know if that works for you."].join("\n");
}

export interface GuardInput {
  projectType: ProjectTypeId;
  brief: BriefField[];
  message: string;
}

export async function guardMessage(input: GuardInput, deps: { llm: LlmClient | null; sleep?: Sleep }): Promise<GuardResult> {
  const warnings: string[] = [];
  const masked = maskContacts(input.message);
  const message = masked.text;
  const statusByDim = new Map(input.brief.map((f) => [f.dimension, f.status] as const));
  const ai: AiInfo = { attempts: 0, rateLimited: false, model: null };

  let modelAsks: ModelAsk[] | null = null;
  if (deps.llm) {
    modelAsks = (await askModel(deps.llm, GUARD_SYSTEM, guardUserMessage(input.brief, message), parseGuardReply, warnings, ai, {
      sleep: deps.sleep,
    })) as
      | ModelAsk[]
      | null;
  } else {
    warnings.push("The AI step is not configured, so requests are flagged for review by rule checks only.");
  }

  let drafts: Omit<GuardAsk, "id">[];
  if (modelAsks) {
    drafts = modelAsks.map((a) => {
      const dimension = asDimension(a.dimension);
      const check = verifyQuote(message, a.quote);
      if (check.status === "not_found") {
        return {
          ask: a.ask,
          quote: null,
          span: null,
          dimension,
          verdict: "review" as Verdict,
          reason: "The AI’s quote is not in the message. Check this one yourself.",
          source: "model" as const,
        };
      }
      const r = reconcileVerdict(a.verdict, dimension ? statusByDim.get(dimension) : undefined);
      return {
        ask: a.ask,
        quote: check.quote,
        span: check.span,
        dimension,
        verdict: r.verdict,
        reason: [a.reason, r.adjusted].filter(Boolean).join(" "),
        source: "model" as const,
      };
    });
  } else {
    drafts = ruleAsks(message, statusByDim);
  }

  const asks: GuardAsk[] = drafts.map((d, i) => ({ id: `a${i + 1}`, ...d }));
  const suggestedUpdates = asks
    .filter((a) => a.verdict === "clarifies" && a.dimension && a.quote)
    .map((a) => ({ dimension: a.dimension as DimensionId, quote: a.quote as string, askId: a.id }));
  const replyDraft = draftReply(asks);
  if (asks.length > 0 && !replyDraft) warnings.push("Every item needs your review, so no reply was drafted.");

  return {
    version: 1,
    maskedMessage: message,
    mode: modelAsks ? "model+rules" : "rules-only",
    ai,
    asks,
    suggestedUpdates,
    replyDraft,
    warnings,
  };
}
