/**
 * Evaluates ScopeLock on the hand-labelled set in eval/requests.json.
 *
 *   npm run eval            uses the Adaption model from .env.local (falls back to rules if unset)
 *   npm run eval -- --rules rule checks only, no network
 *   npm run eval -- --file eval/heldout.json   a different labelled set (same format)
 *   --delay <ms>            pause between cases (a rate-limited case is paused and rerun either way)
 *
 * Reports the numbers promised in the plan:
 *   - unquoted Confirmed/Unclear findings (must be 0)
 *   - false Confirmed: a dimension marked Confirmed that a reviewer marked Unclear or Missing
 *   - per-dimension status agreement with the gold labels, and project-type accuracy
 *   - how often the AI step fell back to rules, and latency
 * Results are written to eval/results-<mode>.json.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { AI_BUSY_WARNING, analyzeRequest } from "../src/lib/analyze";
import { adaptionConfigFromEnv, createAdaptionClient } from "../src/lib/llm";
import type { Analysis, DimensionId, ProjectTypeId } from "../src/lib/types";
import { aiNote, argValue, delayArg, loadEnvLocal, rerunWhenBusy, sleep } from "./common";

type Status = "confirmed" | "unclear" | "missing" | "absent";

interface Item {
  id: string;
  source: string;
  text: string;
  projectType: ProjectTypeId;
  gold: Partial<Record<DimensionId, Exclude<Status, "absent">>>;
}

/** One status per dimension: Unclear if anything is vague, else Confirmed, else Missing. */
export function dimensionStatus(a: Analysis, dim: DimensionId): Status {
  const fs = a.findings.filter((f) => f.dimension === dim);
  if (fs.some((f) => f.label === "unclear")) return "unclear";
  if (fs.some((f) => f.label === "confirmed")) return "confirmed";
  if (fs.some((f) => f.label === "missing")) return "missing";
  return "absent";
}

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

  const file = argValue("--file") ?? "eval/requests.json";
  const delayMs = delayArg();
  const { items } = JSON.parse(readFileSync(file, "utf8")) as { items: Item[] };
  if (items.length === 0) {
    console.log(`${file} has no items yet. See eval/LABELLING.md.`);
    return;
  }
  // Results for other files get their own name, so the main eval's results are not overwritten.
  const suffix = file === "eval/requests.json" ? "" : `-${basename(file, ".json")}`;

  let unquoted = 0;
  let falseConfirmed = 0;
  let scored = 0;
  let agree = 0;
  let typeRight = 0;
  let fallbacks = 0;
  const latencies: number[] = [];
  const confusion: Record<string, number> = {};
  const rows: unknown[] = [];

  let rerunCases = 0;
  for (const [i, item] of items.entries()) {
    if (i > 0 && delayMs) await sleep(delayMs);
    let t0 = 0;
    const { result: a, reruns } = await rerunWhenBusy(() => {
      t0 = Date.now();
      return analyzeRequest(item.text, { llm });
    }, AI_BUSY_WARNING);
    const ms = Date.now() - t0;
    if (reruns > 0) rerunCases++;
    latencies.push(ms);
    if (llm && a.mode === "rules-only") fallbacks++;
    if (a.projectType === item.projectType) typeRight++;

    for (const f of a.findings) {
      if (f.label === "missing") continue;
      const ok = f.quote && f.span && a.maskedText.slice(f.span.start, f.span.end) === f.quote;
      if (!ok) unquoted++;
    }

    const mismatches: string[] = [];
    for (const [dim, gold] of Object.entries(item.gold) as [DimensionId, Status][]) {
      const got = dimensionStatus(a, dim);
      scored++;
      confusion[`${gold}->${got}`] = (confusion[`${gold}->${got}`] ?? 0) + 1;
      if (got === gold) agree++;
      else mismatches.push(`${dim}: expected ${gold}, got ${got}`);
      if (got === "confirmed" && gold !== "confirmed") falseConfirmed++;
    }
    rows.push({ id: item.id, mode: a.mode, projectType: a.projectType, ms, ai: a.ai, reruns, mismatches, warnings: a.warnings });
    console.log(`${mismatches.length === 0 ? "✓" : "·"} ${item.id.padEnd(24)} ${String(ms).padStart(6)} ms  ${aiNote(a.ai)}${mismatches.join("; ")}`);
  }

  latencies.sort((x, y) => x - y);
  const summary = {
    mode,
    items: items.length,
    unquotedFindings: unquoted,
    falseConfirmed,
    dimensionAgreement: pct(agree, scored),
    dimensionsScored: scored,
    projectTypeAccuracy: pct(typeRight, items.length),
    aiFallbacks: llm ? fallbacks : "n/a (rules only)",
    casesRerunAfterRateLimit: rerunCases,
    medianLatencyMs: latencies[Math.floor(latencies.length / 2)],
    maxLatencyMs: latencies.at(-1),
    confusion,
  };
  console.log("\n" + JSON.stringify(summary, null, 2));
  writeFileSync(`eval/results-${mode}${suffix}.json`, JSON.stringify({ summary, rows }, null, 2) + "\n");
  console.log(`\nSaved eval/results-${mode}${suffix}.json`);
  if (unquoted > 0) process.exitCode = 1;
}

main();
