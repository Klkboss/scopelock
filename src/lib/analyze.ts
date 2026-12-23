import { z } from "zod";
import { DIMENSIONS, DIMENSION_BY_ID, PROJECT_TYPE_BY_ID, detectProjectType, questionFor } from "./dimensions";
import { type LlmClient, type ChatMessage, LlmError, extractJson } from "./llm";
import { maskContacts } from "./mask";
import { ANALYZE_SYSTEM, analyzeUserMessage, retryMessage } from "./prompts";
import { spansOverlap, verifyQuote } from "./quote";
import { runRules } from "./rules";
import {
  type AiInfo,
  type Analysis,
  type BriefField,
  type ChecklistItem,
  type DimensionId,
  type Finding,
  type ProjectTypeId,
  type Question,
  DIMENSION_IDS,
  LABELS,
  PROJECT_TYPE_IDS,
  TO_BE_CONFIRMED,
} from "./types";
import { findVagueTerms, vagueTermsInside } from "./vague";

/* ---------- Model reply parsing ---------- */

const ModelFindingSchema = z.object({
  dimension: z.enum(DIMENSION_IDS),
  label: z.enum(LABELS),
  value: z.string().trim().min(1).max(300),
  quote: z.string().max(400).nullish(),
  note: z.string().max(300).nullish(),
});
type ModelFinding = z.infer<typeof ModelFindingSchema>;

const ModelReplySchema = z.object({
  projectType: z.string().nullish(),
  findings: z.array(z.unknown()).max(60),
});

export interface ParsedModelReply {
  projectType: ProjectTypeId | null;
  findings: ModelFinding[];
  dropped: number;
}

/** Validates a model reply. Individual bad findings are dropped; a reply with no usable findings is rejected. */
export function parseModelReply(reply: string): ParsedModelReply {
  let raw: unknown;
  try {
    raw = extractJson(reply);
  } catch {
    throw new Error("the reply was not valid JSON");
  }
  const top = ModelReplySchema.safeParse(raw);
  if (!top.success) throw new Error('the JSON needs a "findings" array');
  const findings: ModelFinding[] = [];
  let dropped = 0;
  for (const item of top.data.findings) {
    const r = ModelFindingSchema.safeParse(item);
    if (r.success) findings.push(r.data);
    else dropped++;
  }
  if (findings.length === 0) throw new Error("none of the findings matched the required fields");
  const pt = top.data.projectType?.toLowerCase().trim();
  const projectType = (PROJECT_TYPE_IDS as readonly string[]).includes(pt ?? "") ? (pt as ProjectTypeId) : null;
  return { projectType, findings, dropped };
}

/** Total time the AI step may take for one request, waits included. Routes allow 60 s (maxDuration). */
export const AI_BUDGET_MS = 45_000;
/** Waits before the 1st and 2nd retry after a 429/503 that sent no Retry-After. */
const BUSY_WAITS_MS = [2000, 5000];
const MAX_RETRY_AFTER_MS = 8000;
/** Don't start a call with less time than this left in the budget. */
const MIN_CALL_MS = 5000;

export const AI_BUSY_WARNING = "The AI service is busy (rate limited), so ScopeLock used its rule checks only. Try again in a minute.";

export type Sleep = (ms: number) => Promise<void>;
const realSleep: Sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Asks the model within AI_BUDGET_MS. Retries:
 * - 429/503 (busy): up to 2 times, waiting Retry-After (capped at 8 s) or 2 s then 5 s;
 * - timeouts and other server errors: once, straight away; other 4xx (bad key, unknown model): never;
 * - an unusable reply: once, with the validation error.
 * Fills `ai` with the model id, the number of calls made and whether any call was rate limited.
 */
export async function askModel(
  llm: LlmClient,
  system: string,
  user: string,
  parse: (reply: string) => unknown,
  warnings: string[],
  ai: AiInfo,
  opts: { sleep?: Sleep; now?: () => number } = {},
): Promise<unknown | null> {
  ai.model = llm.model;
  const sleep = opts.sleep ?? realSleep;
  const now = opts.now ?? Date.now;
  const deadline = now() + AI_BUDGET_MS;
  let messages: ChatMessage[] = [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
  let busyRetries = 0;
  let errorRetried = false;
  let parseRetried = false;
  for (;;) {
    let reply: string;
    ai.attempts++;
    try {
      reply = await llm.complete(messages, { timeoutMs: deadline - now() });
    } catch (err) {
      const e = err instanceof LlmError ? err : null;
      const busy = e?.status === 429 || e?.status === 503;
      if (busy) {
        ai.rateLimited = true;
        const wait =
          e?.retryAfterMs !== undefined ? Math.min(e.retryAfterMs, MAX_RETRY_AFTER_MS) : BUSY_WAITS_MS[busyRetries];
        if (busyRetries < BUSY_WAITS_MS.length && deadline - now() - wait >= MIN_CALL_MS) {
          busyRetries++;
          await sleep(wait);
          continue;
        }
        warnings.push(AI_BUSY_WARNING);
        return null;
      }
      const transient = !e || e.status === undefined || e.status >= 500;
      if (transient && !errorRetried && deadline - now() >= MIN_CALL_MS) {
        errorRetried = true;
        continue;
      }
      warnings.push(`${e?.message ?? "The AI step failed."} ScopeLock used its rule checks only.`);
      return null;
    }
    try {
      return parse(reply);
    } catch (err) {
      if (parseRetried || deadline - now() < MIN_CALL_MS) break;
      parseRetried = true;
      messages = [
        ...messages,
        { role: "assistant", content: reply.slice(0, 4000) },
        { role: "user", content: retryMessage((err as Error).message) },
      ];
    }
  }
  warnings.push("The AI reply could not be used after a retry, so ScopeLock used its rule checks only.");
  return null;
}

/* ---------- Pipeline ---------- */

type Draft = Omit<Finding, "id">;

const LABEL_ORDER = { confirmed: 0, unclear: 1, missing: 2 } as const;
const DIM_ORDER = Object.fromEntries(DIMENSION_IDS.map((d, i) => [d, i])) as Record<DimensionId, number>;

export interface AnalyzeDeps {
  llm: LlmClient | null;
  /** Injected by tests so retry waits don't really wait. */
  sleep?: Sleep;
}

export async function analyzeRequest(input: string, deps: AnalyzeDeps): Promise<Analysis> {
  const warnings: string[] = [];
  const masked = maskContacts(input);
  const text = masked.text;
  const vague = findVagueTerms(text);
  const ruleFindings = runRules(text);
  const detected = detectProjectType(text);
  const ai: AiInfo = { attempts: 0, rateLimited: false, model: null };

  let model: ParsedModelReply | null = null;
  if (deps.llm) {
    model = (await askModel(
      deps.llm,
      ANALYZE_SYSTEM,
      analyzeUserMessage(text),
      parseModelReply,
      warnings,
      ai,
      { sleep: deps.sleep },
    )) as ParsedModelReply | null;
  } else {
    warnings.push("The AI step is not configured (ADAPTION_API_KEY and ADAPTION_MODEL), so these are rule checks only.");
  }

  // Project type: keywords decide when they are clear; otherwise the model's guess; otherwise "other".
  let projectType: ProjectTypeId = "other";
  let projectTypeSource: Analysis["projectTypeSource"] = "default";
  if (detected.score >= 2 || (detected.score === 1 && !model?.projectType)) {
    projectType = detected.type;
    projectTypeSource = "rules";
  } else if (model?.projectType && model.projectType !== "other") {
    projectType = model.projectType;
    projectTypeSource = "model";
  } else if (detected.score === 1) {
    projectType = detected.type;
    projectTypeSource = "rules";
  }
  const typeDef = PROJECT_TYPE_BY_ID[projectType];

  const drafts: Draft[] = [];
  let unverified = 0;

  // 1. Model findings, each quote checked against the request.
  for (const f of model?.findings ?? []) {
    if (f.label === "missing") {
      drafts.push({ dimension: f.dimension, label: "missing", value: f.value, quote: null, span: null, note: f.note ?? "", source: "model" });
      continue;
    }
    const check = verifyQuote(text, f.quote);
    if (check.status === "not_found" || !check.span || !check.quote) {
      unverified++;
      drafts.push({
        dimension: f.dimension,
        label: "missing",
        value: DIMENSION_BY_ID[f.dimension].missingValue,
        quote: null,
        span: null,
        note: `The AI suggested “${f.value}”, but its quote is not in the request, so it is not treated as stated.`,
        source: "model",
      });
      continue;
    }
    let label = f.label;
    const notes: string[] = [];
    if (f.note) notes.push(f.note);
    const inside = vagueTermsInside(check.span, vague);
    if (label === "confirmed" && inside.length > 0) {
      label = "unclear";
      notes.push(`“${inside[0].text}” ${inside[0].why}.`);
    }
    drafts.push({ dimension: f.dimension, label, value: f.value, quote: check.quote, span: check.span, note: notes.join(" "), source: "model" });
  }
  if (unverified > 0) {
    warnings.push(`${unverified} AI suggestion${unverified === 1 ? "" : "s"} had a quote that is not in the request and ${unverified === 1 ? "was" : "were"} not treated as stated.`);
  }

  // 2. Rule findings fill in what the model missed (or everything, in rules-only mode).
  for (const r of ruleFindings) {
    const covered = drafts.some(
      (d) => d.dimension === r.dimension && d.span && d.label !== "missing" && spansOverlap(d.span, r.span),
    );
    if (!covered) drafts.push({ ...r, source: "rules" });
  }

  // 3. Every vague term ends up inside an Unclear finding.
  for (const v of vague) {
    const covered = drafts.some((d) => d.span && d.label === "unclear" && spansOverlap(d.span, v.span));
    if (covered) continue;
    // A rule finding that contains the term becomes Unclear instead of getting a second finding.
    const host = drafts.find((d) => d.span && d.label === "confirmed" && spansOverlap(d.span, v.span));
    if (host) {
      host.label = "unclear";
      host.note = [host.note, `“${v.text}” ${v.why}.`].filter(Boolean).join(" ");
      continue;
    }
    drafts.push({
      dimension: v.dimension,
      label: "unclear",
      value: `“${v.text}” ${v.why}`,
      quote: v.text,
      span: v.span,
      note: "",
      source: "rules",
    });
  }

  // 4. Missing items: at most one per dimension, only where nothing was said, only for relevant dimensions.
  const stated = new Set(drafts.filter((d) => d.label !== "missing").map((d) => d.dimension));
  const missingByDim = new Map<DimensionId, Draft>();
  for (const d of drafts.filter((x) => x.label === "missing")) {
    if (stated.has(d.dimension) || !typeDef.relevant.includes(d.dimension)) continue;
    const prev = missingByDim.get(d.dimension);
    if (!prev) missingByDim.set(d.dimension, d);
    else if (d.note && !prev.note.includes(d.note)) prev.note = [prev.note, d.note].filter(Boolean).join(" ");
  }
  for (const dim of typeDef.relevant) {
    if (stated.has(dim) || missingByDim.has(dim)) continue;
    missingByDim.set(dim, {
      dimension: dim,
      label: "missing",
      value: DIMENSION_BY_ID[dim].missingValue,
      quote: null,
      span: null,
      note: `Not mentioned. ${typeDef.label} projects need this decided.`,
      source: "checklist",
    });
  }

  // 5. Remove exact duplicates, then order by dimension, label and position.
  const seen = new Set<string>();
  const kept = [
    ...drafts.filter((d) => d.label !== "missing"),
    ...missingByDim.values(),
  ].filter((d) => {
    const key = `${d.dimension}|${d.label}|${d.span?.start ?? ""}|${d.span?.end ?? ""}|${d.span ? "" : d.value}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  kept.sort(
    (a, b) =>
      DIM_ORDER[a.dimension] - DIM_ORDER[b.dimension] ||
      LABEL_ORDER[a.label] - LABEL_ORDER[b.label] ||
      (a.span?.start ?? Infinity) - (b.span?.start ?? Infinity),
  );
  const findings: Finding[] = kept.map((d, i) => ({ id: `f${i + 1}`, ...d }));

  return {
    version: 1,
    maskedText: text,
    masked: { emails: masked.emails, phones: masked.phones },
    projectType,
    projectTypeSource,
    mode: model ? "model+rules" : "rules-only",
    ai,
    findings,
    questions: buildQuestions(findings, projectType),
    brief: buildBrief(findings, projectType),
    checklist: buildChecklist(findings, projectType),
    warnings,
  };
}

/* ---------- Outputs built from findings (deterministic) ---------- */

export const MAX_QUESTIONS = 7;

export function buildQuestions(findings: Finding[], projectType: ProjectTypeId): Question[] {
  const typeDef = PROJECT_TYPE_BY_ID[projectType];
  const out: Omit<Question, "id">[] = [];
  for (const dim of DIMENSIONS) {
    const open = findings.filter((f) => f.dimension === dim.id && f.label !== "confirmed");
    if (open.length === 0) continue;
    const quotes = [...new Set(open.filter((f) => f.label === "unclear" && f.quote).map((f) => f.quote as string))];
    const base = questionFor(dim.id, projectType);
    const text = quotes.length
      ? `You mentioned “${quotes.slice(0, 2).join("” and “")}”. ${base}`
      : base;
    const priority = dim.weight + (typeDef.critical.includes(dim.id) ? 5 : 0) + (quotes.length ? 1 : 0);
    out.push({ dimension: dim.id, findingIds: open.map((f) => f.id), text, priority });
  }
  out.sort((a, b) => b.priority - a.priority || DIM_ORDER[a.dimension] - DIM_ORDER[b.dimension]);
  return out.slice(0, MAX_QUESTIONS).map((q, i) => ({ id: `q${i + 1}`, ...q }));
}

export function buildBrief(findings: Finding[], projectType: ProjectTypeId): BriefField[] {
  const relevant = new Set<DimensionId>(PROJECT_TYPE_BY_ID[projectType].relevant);
  for (const f of findings) relevant.add(f.dimension);
  return DIMENSIONS.filter((d) => relevant.has(d.id)).map((d) => {
    const confirmed = findings.filter((f) => f.dimension === d.id && f.label === "confirmed");
    return {
      dimension: d.id,
      title: d.title,
      value: confirmed.length ? confirmed.map((f) => f.value).join("; ") : TO_BE_CONFIRMED,
      status: confirmed.length ? "confirmed" : "to_be_confirmed",
      evidence: confirmed.map((f) => f.quote).filter((q): q is string => Boolean(q)),
    };
  });
}

export function buildChecklist(findings: Finding[], projectType: ProjectTypeId): ChecklistItem[] {
  const relevant = PROJECT_TYPE_BY_ID[projectType].relevant;
  const items: Omit<ChecklistItem, "id">[] = [];
  for (const dim of ["deliverables", "features"] as const) {
    const confirmed = findings.filter((f) => f.dimension === dim && f.label === "confirmed");
    const mentioned = findings.some((f) => f.dimension === dim);
    if (confirmed.length === 0) {
      if (!relevant.includes(dim) && !mentioned) continue;
      items.push({
        text: `${DIMENSION_BY_ID[dim].title}: ${TO_BE_CONFIRMED}`,
        status: "to_be_confirmed",
        findingIds: findings.filter((f) => f.dimension === dim).map((f) => f.id),
      });
    } else {
      for (const f of confirmed) items.push({ text: f.value, status: "confirmed", findingIds: [f.id] });
    }
  }
  return items.map((it, i) => ({ id: `c${i + 1}`, ...it }));
}
