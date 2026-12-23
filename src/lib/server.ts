import "server-only";
import { adaptionConfigFromEnv, createAdaptionClient, type LlmClient } from "./llm";

let cached: LlmClient | null | undefined;

/** The Adaption client, or null when ADAPTION_API_KEY / ADAPTION_MODEL are not set (rules-only mode). */
export function getLlm(): LlmClient | null {
  if (cached === undefined) {
    const config = adaptionConfigFromEnv();
    cached = config ? createAdaptionClient(config) : null;
  }
  return cached;
}

/* A small in-memory rate limit. It resets when the server restarts and is per instance,
   which is enough to stop accidental loops and casual abuse of the API key. */
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = Number(process.env.RATE_LIMIT_PER_MINUTE) || 20;
const hits = new Map<string, number[]>();

export function rateLimited(request: Request): boolean {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > MAX_PER_WINDOW;
}

export function jsonError(status: number, error: string): Response {
  return Response.json({ error }, { status });
}

/** Reads a JSON body with a size cap, without ever logging it. */
export async function readJson(request: Request, maxBytes = 64_000): Promise<unknown> {
  const text = await request.text();
  if (text.length > maxBytes) throw new Error("too_large");
  return JSON.parse(text);
}
