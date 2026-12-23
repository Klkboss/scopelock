/**
 * Evaluates the scope guard on the hand-labelled cases in eval/guard-cases.json.
 *
 *   npm run eval:guard            uses the Adaption model from .env.local (falls back to rules if unset)
 *   npm run eval:guard -- --rules rule checks only, no network
 *   --file eval/guard-heldout.json  a different labelled set (same format)
 *   --delay <ms>                    pause between cases (a rate-limited case is paused and rerun either way)
 *
 * Reports:
 *   - unquotedAsks: asks whose quote is not in the message (must be 0)
 *   - verdictAccuracy: expected asks found with the right verdict (a missed ask counts as wrong)
 *     (alsoAccept lists other acceptable verdicts; verdictAccuracyUntuned leaves out cases marked "tuned")
 *   - newScopeRecall: expected new_scope asks reported as new_scope (target 80%+)
 *   - paidWorkCaught: expected new_scope or decision_needed asks reported as either (target 80%+)
 *   - spuriousAsks: asks that match no expected ask, including asks raised on small talk
 * Results are written to eval/results-guard-<mode>.json (or results-guard-<mode>-<file name>.json with --file).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { AI_BUSY_WARNING } from "../src/lib/analyze";
import { DIMENSION_BY_ID } from "../src/lib/dimensions";
import { guardMessage } from "../src/lib/guard";
import { adaptionConfigFromEnv, createAdaptionClient } from "../src/lib/llm";
import { spansOverlap } from "../src/lib/quote";
import { type DimensionId, GuardBodySchema, type ProjectTypeId, type Verdict } from "../src/lib/types";
import { aiNote, argValue, delayArg, loadEnvLocal, rerunWhenBusy, sleep } from "./common";

interface Case {
  id: string;
  projectType: ProjectTypeId;
  brief: { dimension: DimensionId; status: "confirmed" | "to_be_confirmed"; value: string; evidence?: string[] }[];
  message: string;
  /** A prompt was tuned on this case, so it also gets reported separately. */
  tuned?: boolean;
  expected: { quote: string; verdict: Verdict; alsoAccept?: Verdict[] }[];
}

const PAID: Verdict[] = ["new_scope", "decision_needed"];

function pct(n: number, d: number) {
  return d === 0 ? "n/a" : `${((100 * n) / d).toFixed(1)}%`;
}

async function main() {
  loadEnvLocal();
  const rulesOnly = process.argv.includes("--rules");
  const config = rulesOnly ? null : adaptionConfigFromEnv();
  const llm = config ? createAdaptionClient(config) : null;
  const mode = llm ? `model-${config!.model.replace(/[^a-z0-9.-]/gi, "_")}` : "rules";
  if (!rulesOnly && !llm) console.log("ADAPTION_API_KEY or ADAPTION_MODEL not set: running rule checks only.\n");

  const file = argValue("--file") ?? "eval/guard-cases.json";
  const delayMs = delayArg();
  const { items } = JSON.parse(readFileSync(file, "utf8")) as { items: Case[] };
  if (items.length === 0) {
    console.log(`${file} has no cases yet. See eval/LABELLING.md.`);
    return;
  }
  // Results for other files get their own name, so the main results are not overwritten.
  const suffix = file === "eval/guard-cases.json" ? "" : `-${basename(file, ".json")}`;

  let expectedTotal = 0;
  let correct = 0;
  let untunedTotal = 0;
  let untunedCorrect = 0;
  let paidExpected = 0;
  let paidCaught = 0;
  let newScopeExpected = 0;
  let newScopeFound = 0;
  let unquoted = 0;
  let spurious = 0;
  let fallbacks = 0;
  const latencies: number[] = [];
  const confusion: Record<string, number> = {};
  const rows: unknown[] = [];

  let rerunCases = 0;
  for (const [i, c] of items.entries()) {
    if (i > 0 && delayMs) await sleep(delayMs);
    // Same validation and defaults as POST /api/guard.
    const input = GuardBodySchema.parse({
      projectType: c.projectType,
      message: c.message,
      brief: c.brief.map((f) => ({ ...f, title: DIMENSION_BY_ID[f.dimension].title })),
    });
    let t0 = 0;
    const { result: r, reruns } = await rerunWhenBusy(() => {
      t0 = Date.now();
      return guardMessage(input, { llm });
    }, AI_BUSY_WARNING);
    const ms = Date.now() - t0;
    if (reruns > 0) rerunCases++;
    latencies.push(ms);
    if (llm && r.mode === "rules-only") fallbacks++;

    for (const a of r.asks) {
      if (!a.quote || !a.span || r.maskedMessage.slice(a.span.start, a.span.end) !== a.quote) unquoted++;
    }

    const expectedSpans = c.expected.map((e) => {
      const at = r.maskedMessage.indexOf(e.quote);
      if (at < 0) throw new Error(`${c.id}: expected quote "${e.quote}" is not in the message`);
      return { start: at, end: at + e.quote.length };
    });

    const mismatches: string[] = [];
    c.expected.forEach((e, i) => {
      const span = expectedSpans[i];
      // The model ask covering most of the expected phrase answers for it; other asks overlapping it are not spurious.
      let best: { verdict: Verdict; reason: string; overlap: number } | null = null;
      for (const a of r.asks) {
        if (!a.span || !spansOverlap(a.span, span)) continue;
        const overlap = Math.min(a.span.end, span.end) - Math.max(a.span.start, span.start);
        if (!best || overlap > best.overlap) best = { verdict: a.verdict, reason: a.reason, overlap };
      }
      const got = best?.verdict ?? "none";
      const ok = got === e.verdict || (e.alsoAccept ?? []).includes(got as Verdict);
      expectedTotal++;
      confusion[`${e.verdict}->${got}`] = (confusion[`${e.verdict}->${got}`] ?? 0) + 1;
      if (e.verdict === "new_scope") newScopeExpected++;
      if (e.verdict === "new_scope" && got === "new_scope") newScopeFound++;
      if (PAID.includes(e.verdict)) {
        paidExpected++;
        if (PAID.includes(got as Verdict)) paidCaught++;
      }
      if (!c.tuned) untunedTotal++;
      if (ok) {
        correct++;
        if (!c.tuned) untunedCorrect++;
      } else mismatches.push(`"${e.quote}": expected ${e.verdict}, got ${got}${best ? ` (${best.reason})` : ""}`);
    });

    const extra = r.asks.filter((a) => a.span && !expectedSpans.some((s) => spansOverlap(s, a.span!)));
    spurious += extra.length;
    for (const a of extra) mismatches.push(`extra ask "${a.quote}" (${a.verdict}: ${a.reason})`);

    rows.push({
      id: c.id,
      mode: r.mode,
      ms,
      ai: r.ai,
      reruns,
      mismatches,
      asks: r.asks.map((a) => ({ quote: a.quote, dimension: a.dimension, verdict: a.verdict, reason: a.reason })),
      warnings: r.warnings,
    });
    console.log(`${mismatches.length === 0 ? "✓" : "·"} ${c.id.padEnd(34)} ${String(ms).padStart(6)} ms  ${aiNote(r.ai)}${mismatches.join("; ")}`);
  }

  latencies.sort((x, y) => x - y);
  const summary = {
    mode,
    cases: items.length,
    expectedAsks: expectedTotal,
    unquotedAsks: unquoted,
    verdictAccuracy: pct(correct, expectedTotal),
    verdictAccuracyUntuned: pct(untunedCorrect, untunedTotal),
    newScopeRecall: pct(newScopeFound, newScopeExpected),
    paidWorkCaught: pct(paidCaught, paidExpected),
    spuriousAsks: spurious,
    aiFallbacks: llm ? fallbacks : "n/a (rules only)",
    casesRerunAfterRateLimit: rerunCases,
    medianLatencyMs: latencies[Math.floor(latencies.length / 2)],
    maxLatencyMs: latencies.at(-1),
    confusion,
  };
  console.log("\n" + JSON.stringify(summary, null, 2));
  writeFileSync(`eval/results-guard-${mode}${suffix}.json`, JSON.stringify({ summary, rows }, null, 2) + "\n");
  console.log(`\nSaved eval/results-guard-${mode}${suffix}.json`);
  if (unquoted > 0) process.exitCode = 1;
}

main();
