import { readFileSync } from "node:fs";

/** Loads .env.local into process.env without overriding variables already set. Never prints values. */
export function loadEnvLocal() {
  try {
    for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  } catch {
    // no .env.local
  }
}

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The value after a flag such as --file, or undefined when the flag is absent. */
export function argValue(flag: string): string | undefined {
  const at = process.argv.indexOf(flag);
  if (at < 0) return undefined;
  const value = process.argv[at + 1];
  if (!value || value.startsWith("--")) throw new Error(`${flag} needs a value`);
  return value;
}

/** --delay <ms>: a pause between eval cases, to stay under the service's rate limit. */
export function delayArg(): number {
  const ms = Number(argValue("--delay") ?? 0);
  if (!Number.isFinite(ms) || ms < 0) throw new Error("--delay needs a number of milliseconds");
  return ms;
}

/** "2 calls, rate-limited" style note for one case's AI step, so slow cases explain themselves. */
export function aiNote(ai: { attempts: number; rateLimited: boolean }): string {
  return `${ai.attempts} call${ai.attempts === 1 ? "" : "s"}${ai.rateLimited ? ", rate-limited" : ""}`.padEnd(20);
}

const BUSY_PAUSE_MS = 30_000;
const MAX_BUSY_RERUNS = 3;

/**
 * Runs one eval case. If the AI step fell back because the service was rate limited, pauses and
 * runs the case again, so the eval measures the model rather than the rate limit.
 */
export async function rerunWhenBusy<T extends { warnings: string[] }>(
  run: () => Promise<T>,
  busyWarning: string,
  pause: (ms: number) => Promise<void> = sleep,
): Promise<{ result: T; reruns: number }> {
  let result = await run();
  let reruns = 0;
  while (result.warnings.includes(busyWarning) && reruns < MAX_BUSY_RERUNS) {
    reruns++;
    console.log(`  rate limited: pausing ${BUSY_PAUSE_MS / 1000} s, then running this case again (${reruns}/${MAX_BUSY_RERUNS})`);
    await pause(BUSY_PAUSE_MS);
    result = await run();
  }
  return { result, reruns };
}
